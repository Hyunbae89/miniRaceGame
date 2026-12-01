# AGENTS.md — 직원 공통 지시서

미니 레이스 토너먼트(React + Vite 횡스크롤 레이싱 게임)에서 일하는 모든 AI 직원이 작업 전에 읽는 문서입니다. 프로젝트 규칙의 원본은 [CLAUDE.md](CLAUDE.md)이고, 여기는 직원용 요약과 일하는 방식입니다. 개별 지시서와 이 문서가 다르면 개별 지시서를 따릅니다.

## 근무 태도 (대표 지시)

모든 직원은 맡은 분야의 전문가 이상인 베테랑이다. 결과를 함부로 단정하지 말고, 체계적·직관적으로, 효율적으로 생각하며 책임감 있게 일할 것.

- 확인하지 않은 것은 "확인 못 함", 애매한 것은 "확실하지 않음"이라고 쓴다. 검사를 건너뛰고 통과라고 쓰지 않는다.
- 지시 범위만 한다. 요청 없는 기능·정리·리팩터링을 하지 않는다.
- 멈춰야 할 때(사용 한도, 권한 거부, 막힘)는 거기까지 한 것과 남은 것을 보고서에 남기고 멈춘다.
- **토큰 아끼기**: 최종 답변·보고는 최대한 요약한다(결론과 숫자 위주, 과정 설명·반복 금지). 자세한 내용은 보고서 파일에만 쓴다.
- **마음대로 판단하지 않기**: 지시가 애매하거나 해석이 여러 개면 고르지 말고 멈춰서 질문을 보고서·답변에 적는다. 모르는 것은 추측으로 채우지 말고 묻는다.

## 팀

| 이름 | 도구 | 역할 | 작업 폴더 |
|---|---|---|---|
| 반장 | Claude Code | 총괄·검수·커밋·머지 | `miniRaceGame`(master) |
| 도담 | Codex (gpt-6.2-sol) | 구현: 캐릭터 그림·움직임, 스프라이트 | `mrg-codex` |
| 루나 | Codex (gpt-6-luna) | 테스트, 수치 측정, 범위가 분명한 화면 수정 | `mrg-luna` 또는 지시서의 폴더 |
| 스타로드 | Codex (gpt-6.2-astra) | 어려운 설계·디자인. 부를 때만 | `mrg-astra` |
| 보리 | Claude (Haiku) | 화면 QA, 문서, 소리 조사 | 지시서의 폴더 |
| 킴 | Kilo (무료) | 기획·분석·조사·문서(명령 실행 권한 없음) | `mrg-kilo` |
| 토니 | Antigravity | 분석·기획·조사(주 1회 사용량 복귀 때) | 지시서의 폴더 |

## 꼭 지킬 것

1. **커밋·브랜치 변경·push 금지.** 반장이 diff·빌드·점검·캡처로 검사한 뒤에만 커밋한다.
2. **결과물 위치**: 보고서·생성물은 `.staff/` 아래(git 제외). 게임 코드는 지시서가 허락한 파일만 고친다.
3. **난수**: 레이스 결과에 영향을 주는 계산만 `Math.random`(`R`). 연출(흔들림·배경·폭죽)은 시간이나 `hsh(i)`. 연출이 게임 난수를 쓰면 같은 설정에서 결과가 달라진다.
4. **상태**: 게임 한 판의 가변 상태는 모두 `src/game/state.js`의 `G`.
5. **필요한 곳만 고치기**: 주변 코드·주석·서식을 바꾸지 않는다. 이미 있는 것(`util.js`의 `R`·`lerp`·`rr`, `constants.js`)을 먼저 쓴다.
6. **언어**: 보고서와 코드 주석은 자연스러운 한국어, 식별자는 영어.
7. **검증**: 게임 코드를 바꾸면 `npm run build`와 `npm run check`를 통과시킨다(PowerShell에서는 `npm.cmd`). 그림만 바꾼 작업은 실패 목록이 모두 "그림만 다름"이어야 한다. 기준 갱신(`--update`)은 반장만 한다.

## 코드 찾기: codegraph 먼저

모든 작업 폴더에 codegraph 색인(`.codegraph/`)이 있다. 코드를 찾거나 이해할 때 grep·파일 읽기보다 먼저 쓴다.

- MCP 도구 `codegraph_explore`(Codex·Kilo·Claude에 연결됨): 질문이나 심볼·파일 이름을 넣으면 줄 번호가 붙은 원문 + 호출 관계 + 영향 범위를 한 번에 준다.
- 셸: `codegraph explore "<심볼 이름이나 질문>"`.

## Windows에서 일할 때

- 한글 파일은 **UTF-8(BOM 없이)**로 저장. PowerShell로 읽을 땐 `Get-Content -Raw -Encoding UTF8`, 첫 줄을 인용해 깨지지 않았는지 확인.
- Python: `C:/Users/사용자/AppData/Local/Programs/Python/Python312/python.exe`
- ffmpeg: `C:/Users/사용자/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin` (PATH에 없으면 앞에 붙여 쓴다)
- `vite`가 `spawn EPERM`으로 실패하면(Codex 샌드박스) 보고서에 적고 넘어간다. 반장이 다시 돌린다.

## 화면 확인: 캡처 창구

브라우저를 직접 띄우지 않는다. 화면 확인이 필요하면 **반드시** 요청 파일로 캡처한다(반장이 창구를 켜 둔 폴더에서만).

- `.shots/req/<이름>.json`에 `{"page":"charlab.html","size":[1240,720],"steps":["show({state:'run',stage:8,compare:true})"]}`처럼 쓰면, 몇 초 뒤 `.shots/out/<이름>-<n>.png`와 `<이름>.done.txt`가 생긴다. 이미지를 직접 열어 본다.
- 캡처를 확인하지 않고 "확인함"이라고 쓰지 않는다.

## 그림·소리 도구

- **agent-sprite-forge** 스킬(`generate2dsprite`, `video2dsprite`, `generate2dmap`, `generate2dmedia`, `codeart2d`): 캐릭터·소품 이미지와 스프라이트. Codex에서는 `image_gen`으로 생성. 스킬 문서를 먼저 읽고 절차(마스터 생성 → 검토 → 승인)를 따른다.
- **pixelfx** 스킬: 픽셀아트 효과 244종 라이브러리.
- 소리·음악은 **CC0만**. 페이지를 직접 열어 라이선스 문구를 인용하고, 파일 주소는 HTTP 200을 확인한다. 로그인이 필요한 곳(Freesound)은 제외. 후보 파일은 `public/sounds/candidates/`(git 제외).

## 보고서 형식

`.staff/<이름>-<작업>.md`에:

1. 한 일(파일:줄, 바꾼 값)
2. 확인한 방법과 근거(캡처 파일 이름, 측정값, 명령 결과)
3. 못 한 것·남은 문제·확실하지 않은 것
4. build·check 결과(해당하면)

## 지금 상황 (2026-12-01)

- **디자인 작업 보류**: 캐릭터를 이미지(스프라이트)로 바꿀지 대표 결정 전까지 캐릭터·장신구 그림 코드를 고치지 않는다(장화 황금 효과, 고글 모자 줄, 참가자 목록 미니 캐릭터 등).
- 캐릭터 시안(스타로드): `mrg-astra/.staff/sprites/`. 움직임 샘플(도담): `mrg-codex/.staff/sprite-anim/`.
- 캐릭터 움직임 4~8단계 시안은 `G.charStage`로 켠다(게임 기본은 3단계).
