#!/usr/bin/env bash
# Verifies the panel once a host serves it under `/panel/`.
#
#   bash scripts/verify-panel.sh [origin]        # default: the living demo
#
# It checks the four things a deployment can get wrong — the mount point, the
# document being the panel's and not the origin's front page, same-origin calls,
# and the permission seam — plus the answers the panel reads. Exit code 0 means
# every assertion passed; anything else prints what failed.
set -uo pipefail

ORIGIN="${1:-https://manager-demo.ixaya.org}"
PANEL="$ORIGIN/panel/"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAILURES=0

pass() { printf 'PASS  %s\n' "$1"; }
fail() {
  printf 'FAIL  %s\n' "$1"
  FAILURES=$((FAILURES + 1))
}
check() { if [ "$1" = "0" ]; then pass "$2"; else fail "$2"; fi; }

# 1. The mount point answers 200 and serves HTML.
status=$(curl -sS -o "$TMP/panel.html" -w '%{http_code}' "$PANEL")
[ "$status" = "200" ]; check $? "GET $PANEL -> 200 (got $status)"
if grep -qi '<html' "$TMP/panel.html"; then pass "the answer is an HTML document"; else fail "the answer is not HTML"; fi

# 2. It is the panel's document, not the one the origin serves at its root.
root_status=$(curl -sS -o "$TMP/root.html" -w '%{http_code}' "$ORIGIN/")
if [ "$root_status" = "200" ] && cmp -s "$TMP/panel.html" "$TMP/root.html"; then
  fail "the panel serves the same bytes as $ORIGIN/ (the deploy did not land, or a rewrite eats /panel/)"
else
  pass "the panel document differs from $ORIGIN/ ($root_status at the root)"
fi

# 3. Its asset paths carry the mount point, and they answer.
asset=$(grep -oE '/panel/assets/[A-Za-z0-9._-]+\.js' "$TMP/panel.html" | head -1)
if [ -n "$asset" ]; then
  asset_status=$(curl -sS -o /dev/null -w '%{http_code}' "$ORIGIN$asset")
  [ "$asset_status" = "200" ]; check $? "asset $asset -> 200 (got $asset_status)"
else
  fail "the panel HTML names no /panel/assets/ script"
fi

# 4. The panel does not carry the public site's navigation, and is not indexable.
if grep -qi '<nav' "$TMP/panel.html"; then
  fail "the panel HTML contains a <nav> element (the public site's navigation?)"
else
  pass "the panel HTML contains no <nav>"
fi
if grep -qi 'noindex' "$TMP/panel.html"; then pass "the panel declares noindex"; else fail "the panel does not declare noindex"; fi

# 5. The API of the same origin answers, and the seam refuses where it must.
login() {
  curl -sS -X POST "$ORIGIN/auth/api/login" -H 'Content-Type: application/json' \
    -d "{\"username\":\"$1\",\"password\":\"$2\"}" |
    sed -n 's/.*"api_key":"\([^"]*\)".*/\1/p'
}
key_of() { [ -n "$1" ] && pass "login $2 -> api_key issued" || fail "login $2 issued no key"; }

ADMIN=$(login demo.admin@example.com DemoAdmin2026)
VIEWER=$(login demo.viewer@example.com DemoViewer2026)
key_of "$ADMIN" demo.admin
key_of "$VIEWER" demo.viewer

code() { curl -sS -o "$TMP/body.json" -w '%{http_code}' -H "X-API-KEY: $1" "$ORIGIN$2"; }

[ "$(code "$ADMIN" /livedemo/api/installed)" = "200" ]; check $? "installed answers 200 with demo.admin"
modules=$(grep -o 'ixaya-manager-module' "$TMP/body.json" | wc -l | tr -d ' ')
[ "$modules" -ge 10 ]; check $? "installed names $modules modules (expected 10)"

[ "$(code "$ADMIN" /livedemo/api/overview)" = "200" ]; check $? "overview answers 200 with demo.admin"
[ "$(code "$VIEWER" /livedemo/api/probe/write)" = "401" ]; check $? "probe/write answers 401 with demo.viewer (the seam refuses)"
[ "$(code "$ADMIN" /livedemo/api/probe/write)" = "200" ]; check $? "probe/write answers 200 with demo.admin"
[ "$(code "$VIEWER" /admin/api/dashboard)" = "401" ]; check $? "admin dashboard answers 401 with demo.viewer"
[ "$(code "$ADMIN" /admin/api/dashboard)" = "200" ]; check $? "admin dashboard answers 200 with demo.admin"

echo
if [ "$FAILURES" = "0" ]; then
  echo "all assertions passed on $ORIGIN"
  exit 0
fi
echo "$FAILURES assertion(s) failed on $ORIGIN"
exit 1
