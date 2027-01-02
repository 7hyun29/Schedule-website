#!/bin/sh
# 모든 테스트를 차례로 실행한다. 하나라도 실패하면 종료 코드 1
cd "$(dirname "$0")" || exit 2
APP=$(cd .. && pwd)/index.html; [ -n "$1" ] && APP=$1
[ -n "$NODE_PATH" ] || NODE_PATH=$(npm root -g 2>/dev/null); [ -n "$CHROME" ] || for c in google-chrome chromium chromium-browser; do CHROME=$(command -v $c) && break; done
export NODE_PATH CHROME; rc=0; sum=''; log=$(mktemp)
for t in "node run.js" "node reg.js" "python3 tab_guard.py" "python3 edit_sheets.py" "node PR4-memo-test.js" "node edit-transfer.js" "node migrate.js" "node manual-sync.js" "node inbox-daily.js" "node today-pick.js"; do
  echo "=== $t"; if $t "$APP" >"$log" 2>&1; then r=통과; else r=실패; rc=1; fi
  grep -E '^FAIL' "$log"; n=$(grep -E 'PASSED|FAILED [0-9]|[0-9]+/[0-9]+ 통과' "$log" | tail -1); [ $r = 실패 ] && tail -5 "$log"
  sum="$sum
$r  $t  $n"
done
rm -f "$log"; echo "$sum"; exit $rc
