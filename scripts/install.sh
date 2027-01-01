#!/usr/bin/env bash
# vibecoding 설치 (맥·리눅스)
#   bash scripts/install.sh                코덱스 + 안티그래비티. 클로드에 아직 설치되지 않았으면 클로드도
#   bash scripts/install.sh --claude       클로드 설치본도 이 폴더의 내용으로 갱신
#   bash scripts/install.sh --codex | --antigravity   고른 것만
#   bash scripts/install.sh --force        원본 저장소를 연결해 쓰는 컴퓨터에서도 그대로 진행
# 규칙 파일은 표식 안쪽만 바꾸고, 바꾸기 전 파일은 ~/.vibecoding-backup 에 보관한다.
# 원본 저장소(git)를 코덱스나 클로드에 연결해 쓰는 컴퓨터에서는 멈춘다.
# 그런 곳에는 이 배포본보다 새로운 내용이 이미 있어, 설치하면 스킬이 두 개가 되거나 옛 내용으로 되돌아간다.
set -euo pipefail

START='<!-- vibecoding:start -->'
END='<!-- vibecoding:end -->'
OLD_TITLE='# vibecoding — 전역 행동 규칙'
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
SHARED="$HOME/.agents/skills/vibecoding"
CLAUDE_SKILL="$HOME/.claude/skills/vibecoding"
BACKUP="$HOME/.vibecoding-backup/$(date +%Y%m%d-%H%M%S)"
[ -f "$SRC/SKILL.md" ] || { echo "SKILL.md를 찾지 못했습니다: $SRC" >&2; exit 1; }

claude=0 codex=0 antigravity=0 force=0
for arg in "$@"; do
  case "$arg" in
    --claude) claude=1 ;; --codex) codex=1 ;; --antigravity) antigravity=1 ;; --force) force=1 ;;
    *) echo "모르는 옵션입니다: $arg (--claude, --codex, --antigravity, --force)" >&2; exit 1 ;;
  esac
done
if [ $((claude + codex + antigravity)) -eq 0 ]; then
  codex=1 antigravity=1
  if [ -d "$HOME/.claude" ] && [ ! -e "$CLAUDE_SKILL" ]; then claude=1; fi
fi

CODEX_DIR="${CODEX_HOME:-$HOME/.codex}"

# 다른 폴더에 연결된 스킬이거나, 이 배포본에 없는 변경 기록(CHANGELOG.md)이 있으면 원본을 쓰는 컴퓨터다
reasons=''
for dir in "$CODEX_DIR/skills/vibecoding" "$CLAUDE_SKILL" "$SHARED"; do
  if [ -L "$dir" ]; then reasons="$reasons  - $dir 가 다른 폴더에 연결되어 있습니다
"
  elif [ -f "$dir/CHANGELOG.md" ] && { [ $claude -eq 1 ] || [ "$dir" != "$CLAUDE_SKILL" ]; }; then reasons="$reasons  - $dir 에 이 배포본보다 자세한 원본이 들어 있습니다
"
  fi
done
if [ -n "$reasons" ] && [ $force -eq 0 ]; then
  printf '\n설치하지 않았습니다. 이 컴퓨터는 원본 저장소의 스킬을 쓰고 있습니다.\n%s' "$reasons"
  echo '아무것도 바꾸지 않았습니다. 새 내용은 원본 저장소에서 받으세요. 위 폴더는 지우지 마세요 (원본 파일까지 지워질 수 있습니다).'
  exit 1
fi

copy_skill() { # $1=설치할 폴더  $2=백업 이름
  local dest="$1" keep=''
  if [ -e "$dest" ]; then
    if [ "$(cd "$dest" && pwd -P)" = "$SRC" ]; then echo "  스킬: 지금 폴더가 설치본이라 복사하지 않았습니다"; return; fi
    mkdir -p "$BACKUP/$2"; cp -R "$dest/." "$BACKUP/$2"
    # 쓰면서 쌓인 검증 기록은 빈 양식으로 덮어쓰지 않는다
    if [ -f "$dest/knowledge/validation-log.md" ]; then keep="$BACKUP/$2/knowledge/validation-log.md"; fi
  fi
  mkdir -p "$dest"
  (cd "$SRC" && tar --exclude='./.git' -cf - .) | (cd "$dest" && tar -xf -)
  if [ -n "$keep" ]; then cp "$keep" "$dest/knowledge/validation-log.md"; fi
  echo "  스킬: $dest"
}

set_rules() { # $1=규칙 파일  $2=스킬 폴더
  local file="$1" block tmp
  mkdir -p "$(dirname "$file")"
  block="$(mktemp)"; tmp="$(mktemp)"
  { echo "$START"; SKILL_DIR="$2" awk '{ while ((i = index($0, "{{SKILL_DIR}}")) > 0) $0 = substr($0, 1, i - 1) ENVIRON["SKILL_DIR"] substr($0, i + 13); print }' "$SRC/global-rules.md"; echo "$END"; } > "$block"
  if [ -s "$file" ]; then
    mkdir -p "$BACKUP"; cp "$file" "$BACKUP/$(basename "$file")"
    if grep -qF "$START" "$file" && grep -qF "$END" "$file"; then
      BLOCK="$block" awk -v s="$START" -v e="$END" 'index($0, s) { while ((getline line < ENVIRON["BLOCK"]) > 0) print line; skip = 1 } !skip { print } index($0, e) { skip = 0 }' "$file" > "$tmp"
    elif grep -qF "$OLD_TITLE" "$file"; then
      echo "  규칙: $file 에 예전에 직접 넣은 규칙이 있어 그대로 두었습니다. 새 규칙을 쓰려면 그 부분을 지우고 다시 실행하세요"
      rm -f "$block" "$tmp"; return
    else
      { cat "$file"; [ -z "$(tail -c 1 "$file")" ] || echo; echo; cat "$block"; } > "$tmp"
    fi
  else
    cat "$block" > "$tmp"
  fi
  cat "$tmp" > "$file"; rm -f "$block" "$tmp"
  echo "  규칙: $file"
}

echo
if [ $((codex + antigravity)) -gt 0 ]; then echo '[코덱스·안티그래비티 공용]'; copy_skill "$SHARED" agents-skill; fi
if [ $codex -eq 1 ]; then
  echo '[코덱스]'
  set_rules "$CODEX_DIR/AGENTS.md" "$SHARED"
  if [ -e "$CODEX_DIR/AGENTS.override.md" ]; then echo "  주의: AGENTS.override.md가 있으면 코덱스가 AGENTS.md를 읽지 않습니다. 필요 없으면 이름을 바꾸세요"; fi
  if [ -e "$CODEX_DIR/skills/vibecoding" ]; then echo "  주의: $CODEX_DIR/skills/vibecoding 에도 스킬이 있어 두 개로 보일 수 있습니다"; fi
fi
if [ $antigravity -eq 1 ]; then echo '[안티그래비티]'; set_rules "$HOME/.gemini/GEMINI.md" "$SHARED"; fi
if [ $claude -eq 1 ]; then echo '[클로드]'; copy_skill "$CLAUDE_SKILL" claude-skill; set_rules "$HOME/.claude/CLAUDE.md" "$CLAUDE_SKILL"
elif [ -e "$CLAUDE_SKILL" ]; then echo '[클로드] 이미 설치되어 있어 건드리지 않았습니다 (갱신하려면 --claude)'; fi
echo
if [ -d "$BACKUP" ]; then echo "바꾸기 전 파일: $BACKUP"; fi
echo '설치했습니다. 켜져 있는 AI 프로그램을 껐다 켠 뒤 "가계부 앱 만들고 싶어"라고 말해 보세요.'
