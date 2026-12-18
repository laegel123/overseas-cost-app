#!/usr/bin/env bash
# 시험 전용 (병합하지 않음) — gh / git push 를 정해진 횟수만 실패시키고 나머지는 진짜 명령을 부른다.
set -euo pipefail
F="$RUNNER_TEMP/faults"
mkdir -p "$F/bin"
for k in PUSH CREATE_BEFORE CREATE_AFTER LABEL; do echo "${!k:-0}" > "$F/$k"; done
REAL_GH=$(command -v gh)
REAL_GIT=$(command -v git)

cat > "$F/common.sh" <<EOT
F="$F"
REAL_GH="$REAL_GH"
REAL_GIT="$REAL_GIT"
EOT
cat >> "$F/common.sh" <<'EOT'
take() {
  local n
  n=$(cat "$F/$1")
  [ "$n" -gt 0 ] || return 1
  echo $((n - 1)) > "$F/$1"
  echo "[TEST] injected fault: $1" >&2
}
EOT
cat > "$F/bin/gh" <<EOT
#!/usr/bin/env bash
. "$F/common.sh"
EOT
cat >> "$F/bin/gh" <<'EOT'
if [ "$1 $2" = "pr create" ]; then
  if take CREATE_BEFORE; then echo "unexpected end of JSON input" >&2; exit 1; fi
  if take CREATE_AFTER; then "$REAL_GH" "$@" >&2; echo "unexpected end of JSON input" >&2; exit 1; fi
fi
if [ "$1" = api ] && take LABEL; then exit 1; fi
exec "$REAL_GH" "$@"
EOT
cat > "$F/bin/git" <<EOT
#!/usr/bin/env bash
. "$F/common.sh"
EOT
cat >> "$F/bin/git" <<'EOT'
if [ "$1" = push ] && take PUSH; then exit 128; fi
exec "$REAL_GIT" "$@"
EOT
chmod +x "$F/bin/gh" "$F/bin/git"
echo "$F/bin" >> "$GITHUB_PATH"
