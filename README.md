# vibecoding

코딩을 전혀 모르는 비개발자를 위한 **자연어 개발 오케스트레이터** — Claude Code · Codex · Antigravity 공용 스킬.

평소 말하듯 요청하면 파일럿이 의도를 파악해 16명의 페르소나(제작·제안·견제·조율·성장·외부전문)에게 명령어 단위로 작업을 배정합니다. 기획 → 디자인 → 모듈 우선 코딩 → 오류수술 → 감사 → 배포 전 과정을 지원하며, 모듈 격리·오류리포트·버전 동기화로 비개발자 대신 수정 범위를 제한하고 변경을 추적합니다.

## 요구 사항

- 다음 중 하나 이상: [Claude Code](https://claude.com/claude-code), [Codex](https://developers.openai.com/codex), [Antigravity](https://antigravity.google)
- 권장 모델: 각 AI의 **가장 높은 모델** (클로드는 Opus — 페르소나·멘토가 안정적으로 작동)

## 구성

| 계층 | 내용 |
|---|---|
| `SKILL.md` | 지도·라우팅 — 모든 명령어와 페르소나의 단일 레지스트리 |
| `commands/` (24) | 진입점 — `/아이디어` `/기획` `/코딩` `/오류수정` `/배포` … + 위키·lab 도메인 |
| `skills/` (14) | 절차서 — 각 명령어의 실행 절차 정본 (s01~s14) |
| `agents/` (6) | 서브에이전트 실행 절차서 (자문·정보·질문생성·범위가드·시뮬레이션·위키관리) |
| `personas/` (17) | 인격·권한 계약 — 앱 16명 + 위키관리자 |
| `meetings/` | **회의체 구성** — 회의 운영 규칙 + 킥오프·체크포인트·결재 양식 |
| `references/` (10) | 지식 베이스 — 기술 기초(TF)·모듈 패턴(MP)·바이브코딩 방법론·역할 긴장 등 |
| `evals/` | 라우팅·정합 회귀 테스트 케이스 |
| `knowledge/` | 검증원장 템플릿 + LLM 위키 룰북 |
| `USER-GUIDE.md` | 사용설명서 (인쇄용 부클릿: `USER-GUIDE-booklet.pdf`) |

## 설치

1. 이 저장소를 내려받아 압축을 풉니다 (Code → Download ZIP, 또는 `git clone`).
2. 설치 파일을 실행합니다.
   - **Windows:** `install.cmd`를 더블클릭합니다. "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누릅니다.
   - **macOS · Linux:** 터미널에서 `bash scripts/install.sh`
3. 켜져 있는 AI 프로그램을 껐다 켭니다.
4. "가계부 앱 만들고 싶어"라고 말해 보세요. 담당자를 알리는 한 줄(예: "📋 기획자가 /아이디어로…")이 먼저 나오면 정상입니다.

설치 파일이 하는 일:

| AI | 스킬 | 전역 규칙 |
|---|---|---|
| Codex | `~/.agents/skills/vibecoding/` | `~/.codex/AGENTS.md` |
| Antigravity | 위와 같은 폴더를 함께 씁니다 | `~/.gemini/GEMINI.md` |
| Claude Code | `~/.claude/skills/vibecoding/` | `~/.claude/CLAUDE.md` |

- 규칙 파일에 이미 적어 둔 내용은 그대로 두고 `<!-- vibecoding:start -->`와 `<!-- vibecoding:end -->` 사이만 바꿉니다. 바꾸기 전 파일은 `~/.vibecoding-backup/`에 보관합니다.
- **Claude Code에 이미 설치되어 있으면 건드리지 않습니다.** 갱신하려면 `install.cmd -Claude` 또는 `bash scripts/install.sh --claude`를 실행하세요. 직접 고친 파일이 있으면 덮어쓰므로 백업에서 되살려야 합니다.
- 새 버전이 나오면 내려받아 다시 실행하면 됩니다. 쌓인 검증 기록(`knowledge/validation-log.md`)은 유지됩니다.
- **전역 규칙을 빼면 안 됩니다.** 멘토와 진입 게이트가 작동하지 않고, Codex에서는 스킬이 켜지지 않습니다 (스킬 목록에 설명을 보여주지 않기 때문).
- **원본 저장소의 스킬을 연결해 쓰는 PC에서는 멈추고 아무것도 바꾸지 않습니다.** 그런 PC에는 더 새로운 내용이 이미 있기 때문입니다. 안내에 나온 폴더는 지우지 마세요.
- 지우려면 위 표의 스킬 폴더를 지우고, 규칙 파일에서 두 표식 사이를 지웁니다.

### 부르는 법

평소 말로 하면 어디서나 같습니다. 명령어로 부를 때만 다릅니다.

| | 명령어 예 |
|---|---|
| Claude Code | `/디자인` |
| Codex | `$vibecoding 디자인` |
| Antigravity CLI | `/vibecoding 디자인` |

한 프로젝트를 여러 AI로 이어서 작업할 수 있습니다. 진행 상태가 프로젝트 폴더의 `docs/`에 저장되므로, 다른 AI에서 같은 폴더를 열고 "이어서"라고 하면 됩니다. 단, 한 번에 한 AI만 고치게 하세요.

> 확인 범위: 설치 파일은 Linux에서 bash와 PowerShell 7로 시험했습니다. Codex CLI 0.180이 스킬과 규칙을 읽는 것까지 확인했습니다. Antigravity는 공식 문서의 위치를 따랐고 실제 실행은 확인하지 못했습니다.

자세한 사용법은 [USER-GUIDE.md](USER-GUIDE.md)를 보세요.

## 이 배포본에 대해

개인 작업 기록을 제외한 **순수 로직 배포본**입니다. 스킬의 규칙·명령어·에이전트·페르소나·회의체 구성·지식 베이스·설명서만 담았습니다.

포함하지 않은 것: 개발 이력(CHANGELOG), 실제 회의록, 검증원장 누적 데이터, 개인 전용 페르소나·에이전트.

`knowledge/validation-log.md`는 빈 템플릿입니다 — 스킬을 쓰면서 각자 환경에서 검증 기록이 누적됩니다.
