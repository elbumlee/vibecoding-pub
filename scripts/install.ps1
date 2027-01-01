<#
  vibecoding 설치 (윈도우) — 저장소의 install.cmd를 더블클릭하면 실행된다.

  하는 일
    1) 스킬 복사: 코덱스·안티그래비티 공용 폴더(~/.agents/skills/vibecoding)
    2) 각 AI의 전역 규칙 파일에 vibecoding 규칙을 넣는다 (표식 안쪽만 바꾸고 나머지는 그대로 둔다)
    3) 바꾸기 전 파일을 ~/.vibecoding-backup 에 보관한다

  옵션
    (없음)         코덱스 + 안티그래비티. 클로드에 아직 설치되지 않았으면 클로드도
    -Claude        클로드 설치본도 이 폴더의 내용으로 갱신
    -Codex / -Antigravity   고른 것만
    -Force         원본 저장소를 연결해 쓰는 PC에서도 그대로 진행

  원본 저장소(git)를 코덱스나 클로드에 연결해 쓰는 PC에서는 멈춘다.
  그런 PC에는 이 배포본보다 새로운 내용이 이미 있어, 설치하면 스킬이 두 개가 되거나 옛 내용으로 되돌아간다.
#>
param(
  [switch]$Claude,
  [switch]$Codex,
  [switch]$Antigravity,
  [switch]$Force,
  [string]$HomeDir = $HOME
)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$start = '<!-- vibecoding:start -->'
$end = '<!-- vibecoding:end -->'
$oldTitle = '# vibecoding ' + [char]0x2014 + ' 전역 행동 규칙'

$source = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $source 'SKILL.md'))) { throw "SKILL.md를 찾지 못했습니다: $source" }

$codexHome = Join-Path $HomeDir '.codex'
if ($HomeDir -eq $HOME -and $env:CODEX_HOME) { $codexHome = $env:CODEX_HOME }
$claudeSkill = Join-Path $HomeDir '.claude/skills/vibecoding'
$sharedSkill = Join-Path $HomeDir '.agents/skills/vibecoding'
if (-not ($Claude -or $Codex -or $Antigravity)) {
  $Codex = $true; $Antigravity = $true
  $Claude = (Test-Path -LiteralPath (Join-Path $HomeDir '.claude')) -and -not (Test-Path -LiteralPath $claudeSkill)
}

# 다른 폴더에 연결된 스킬이거나, 이 배포본에 없는 변경 기록(CHANGELOG.md)이 있으면 원본을 쓰는 PC다
$reasons = @()
foreach ($dir in @((Join-Path $codexHome 'skills/vibecoding'), $claudeSkill, $sharedSkill)) {
  if (-not (Test-Path -LiteralPath $dir)) { continue }
  if ((Get-Item -LiteralPath $dir -Force).LinkType) { $reasons += "$dir 가 다른 폴더에 연결되어 있습니다" }
  elseif ((Test-Path -LiteralPath (Join-Path $dir 'CHANGELOG.md')) -and ($Claude -or $dir -ne $claudeSkill)) { $reasons += "$dir 에 이 배포본보다 자세한 원본이 들어 있습니다" }
}
if ($reasons -and -not $Force) {
  Write-Host ''
  Write-Host '설치하지 않았습니다. 이 PC는 원본 저장소의 스킬을 쓰고 있습니다.'
  $reasons | ForEach-Object { Write-Host "  - $_" }
  Write-Host '아무것도 바꾸지 않았습니다. 새 내용은 원본 저장소에서 받으세요. 위 폴더는 지우지 마세요 (원본 파일까지 지워질 수 있습니다).'
  exit 1
}
$backup = Join-Path $HomeDir ('.vibecoding-backup/' + (Get-Date -Format 'yyyyMMdd-HHmmss'))

function Copy-Skill([string]$dest) {
  $from = (Resolve-Path -LiteralPath $source).ProviderPath.TrimEnd('\', '/')
  if (Test-Path -LiteralPath $dest) {
    if ((Resolve-Path -LiteralPath $dest).ProviderPath.TrimEnd('\', '/') -eq $from) { Write-Host "  스킬: 지금 폴더가 설치본이라 복사하지 않았습니다"; return }
    New-Item -ItemType Directory -Force -Path $backup | Out-Null
    Copy-Item -LiteralPath $dest -Destination (Join-Path $backup ((Split-Path -Leaf (Split-Path -Parent (Split-Path -Parent $dest))).TrimStart('.') + '-skill')) -Recurse -Force
  }
  $count = 0
  Get-ChildItem -LiteralPath $from -Recurse -File -Force | ForEach-Object {
    $rel = $_.FullName.Substring($from.Length + 1)
    if ($rel -match '^\.git[\\/]') { return }
    $to = Join-Path $dest $rel
    # 쓰면서 쌓인 검증 기록은 빈 양식으로 덮어쓰지 않는다
    if (($rel -replace '\\', '/') -eq 'knowledge/validation-log.md' -and (Test-Path -LiteralPath $to)) { return }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
    Copy-Item -LiteralPath $_.FullName -Destination $to -Force
    $count++
  }
  Write-Host "  스킬: $dest ($count개 파일)"
}

function Set-Rules([string]$file, [string]$skillDir) {
  $rules = [IO.File]::ReadAllText((Join-Path $source 'global-rules.md'), $utf8).Replace("`r`n", "`n").Trim()
  $block = $start + "`n" + $rules.Replace('{{SKILL_DIR}}', $skillDir.Replace('\', '/')) + "`n" + $end
  $text = ''
  if (Test-Path -LiteralPath $file) {
    $text = [IO.File]::ReadAllText($file, $utf8)
    New-Item -ItemType Directory -Force -Path $backup | Out-Null
    Copy-Item -LiteralPath $file -Destination (Join-Path $backup (Split-Path -Leaf $file)) -Force
  }
  $a = $text.IndexOf($start); $b = $text.IndexOf($end)
  if ($a -ge 0 -and $b -gt $a) { $text = $text.Substring(0, $a) + $block + $text.Substring($b + $end.Length) }
  elseif ($text.Contains($oldTitle)) { Write-Host "  규칙: $file 에 예전에 직접 넣은 규칙이 있어 그대로 두었습니다. 새 규칙을 쓰려면 그 부분을 지우고 다시 실행하세요"; return }
  elseif ($text.Trim()) { $text = $text.TrimEnd() + "`n`n" + $block + "`n" }
  else { $text = $block + "`n" }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
  [IO.File]::WriteAllText($file, $text, $utf8)
  Write-Host "  규칙: $file"
}

Write-Host ''
if ($Codex -or $Antigravity) { Write-Host '[코덱스·안티그래비티 공용]'; Copy-Skill $sharedSkill }
if ($Codex) {
  Write-Host '[코덱스]'
  Set-Rules (Join-Path $codexHome 'AGENTS.md') $sharedSkill
  if (Test-Path -LiteralPath (Join-Path $codexHome 'AGENTS.override.md')) { Write-Host "  주의: AGENTS.override.md가 있으면 코덱스가 AGENTS.md를 읽지 않습니다. 필요 없으면 이름을 바꾸세요" }
  if (Test-Path -LiteralPath (Join-Path $codexHome 'skills/vibecoding')) { Write-Host "  주의: $codexHome/skills/vibecoding 에도 스킬이 있어 두 개로 보일 수 있습니다" }
}
if ($Antigravity) { Write-Host '[안티그래비티]'; Set-Rules (Join-Path $HomeDir '.gemini/GEMINI.md') $sharedSkill }
if ($Claude) { Write-Host '[클로드]'; Copy-Skill $claudeSkill; Set-Rules (Join-Path $HomeDir '.claude/CLAUDE.md') $claudeSkill }
elseif (Test-Path -LiteralPath $claudeSkill) { Write-Host '[클로드] 이미 설치되어 있어 건드리지 않았습니다 (갱신하려면 -Claude)' }

Write-Host ''
if (Test-Path -LiteralPath $backup) { Write-Host "바꾸기 전 파일: $backup" }
Write-Host '설치했습니다. 켜져 있는 AI 프로그램을 껐다 켠 뒤 "가계부 앱 만들고 싶어"라고 말해 보세요.'
