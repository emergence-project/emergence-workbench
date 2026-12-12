# 84 TeX와 빠진 패키지를 앱에서 설치한다

상위 목표: 없음

**목표.** 사용자가 터미널 없이 앱 화면에서 PDF 컴파일에 필요한 것을 확인하고 설치한다.

- 앱은 TeX가 있는지, 서식마다 빠진 패키지가 무엇인지, tikz 미리 보기에 필요한 `dvisvgm`이 있는지를 보인다.
- 사용자는 단추 하나로 빠진 것을 설치하고, 진행과 오류를 그 자리에서 본다.

12/12 사용자 말: 「svg 변환은 설치하면 좋을 것 같은데, tex과 같이 추가 기능이 필요한 경우 앱에서 설정이나 플러그인에서 사용자가 바로 설치할 수 있게하자.」

**지금 모양(근거).**
- 앱이 보는 것은 `latexmk`가 PATH에 있는지 하나다(`apps/server/src/routes/setup.ts`의 `tex: onPath('latexmk')`). 계정 › TeX 줄은 「latexmk 있음 · 없음」과 「다시 확인」만 보인다(`apps/web/src/SetupChecklist.tsx`).
- 패키지가 빠지면 컴파일이 실패하고, 사용자는 LaTeX 로그의 `File 'multirow.sty' not found`를 읽어야 안다. 12/12 Mac 확인: TinyTeX에 서식 패키지 11개가 없어 노트 PDF가 main에서도 만들어지지 않았다.
- 서식이 쓰는 클래스 · 패키지를 읽어 `kpsewhich`로 빠진 것을 찾는 코드는 이미 테스트에만 있다(`apps/server/src/testkit.ts`의 `texMissing`).
- tikz 미리 보기는 `latex` 뒤에 `dvisvgm`을 부른다(`apps/server/src/figures.ts`). 없으면 「TeX(latex · dvisvgm)가 없음」만 나온다.
- 설치판 서버의 PATH에는 `/Library/TeX/texbin`만 있고 `~/Library/TinyTeX/bin/*`가 없다(`desktop/src-tauri/src/main.rs`의 `bundled_path_env`). 서비스 실행(`scripts/serve.sh`)만 TinyTeX를 찾는다.

**바꿀 것.**
1. **찾기(서버, 새 파일 `apps/server/src/texTools.ts`).**
   - TeX 배포판: `kpsewhich -var-value=SELFAUTOPARENT`로 뿌리 폴더를 읽는다. 이름은 TinyTeX · MacTeX(TeX Live) · 그 밖의 TeX Live · MiKTeX로 가른다. 연도(`tlmgr --version`)도 읽는다.
   - 설치 권한: 뿌리 폴더에 쓸 수 있으면 앱이 `tlmgr`를 바로 돌린다. 쓸 수 없으면(MacTeX는 관리자 소유) 관리자 권한이 필요하다고 본다.
   - 필요한 것: 쓰는 곳마다 묶는다.
     - 노트 PDF: 연구노트 스타일(`templates/latex/rw-research-note.sty`)이 부르는 패키지.
     - 서식마다: 문서 클래스(`.cls`)와 고른 패키지(`.sty`). 설정 › LaTeX의 서식 모음에서 읽는다.
     - tikz 미리 보기: `standalone.cls` · `tikz.sty`와 프로그램 `dvisvgm`.
   - 이 읽기는 `testkit.ts`의 규칙을 `packages/core`의 함수 하나로 옮겨 테스트와 앱이 함께 쓴다.
   - 빠진 것: 위 파일을 `kpsewhich` 한 번으로 찾고, 프로그램은 PATH로 찾는다.
   - 파일 → tlmgr 꾸러미 이름: 서식이 쓰는 것은 표로 둔다(예: `amssymb.sty` → `amsfonts`, `multirow.sty` → `multirow`, `tikz.sty` → `pgf`, `kotex.sty` → `kotex-utf`). 표에 없는 것은 설치할 때 `tlmgr search --global --file /<파일>`로 찾는다.
   - PATH: 서버가 시작할 때와 찾을 때 `~/Library/TinyTeX/bin/*`가 PATH에 없으면 더한다. 설치판도 TinyTeX를 찾는다.
2. **API(`packages/core/src/contract/tex.ts`, `apps/server/src/routes/tex.ts`).**
   - `GET /api/tex`: 배포판 · 연도 · 설치 권한 · 쓰는 곳마다의 필요한 것과 빠진 것 · 설치 중인 일.
   - `POST /api/tex/install`: 지금 빠진 것 전부를 `tlmgr install`로 설치한다. 요청에 꾸러미 이름을 받지 않는다. 서버가 빠진 것에서 고른다. 한 번에 하나만 돈다.
   - 설치 중인 일은 서버 메모리에 둔다: 단계(준비 · 받기 · 설치 · 확인) · 끝낸 꾸러미 수 · 마지막 출력 몇 줄 · 결과. 화면은 1초마다 읽는다.
   - `tlmgr`가 「tlmgr itself needs to be updated」를 내면 `tlmgr update --self`를 한 번 돌리고 다시 설치한다.
   - 원격 저장소의 연도가 더 새로우면(TinyTeX가 지난해 판) 설치하지 않고 이유와 고치는 길(TinyTeX 다시 설치)을 적는다.
   - 시간 한도는 15분이다. 넘으면 멈추고 그때까지 설치한 것과 남은 것을 적는다.
   - TeX가 없을 때의 설치는 정할 것 ②를 따른다.
3. **화면.** 자리는 정할 것 ①을 따른다. 추천 (가)의 모양:
   - 설정 › LaTeX 맨 위에 「TeX」 절을 둔다. 첫 줄은 배포판 · 연도와 상태(다 있음 · 빠진 것 N개 · TeX 없음)다.
   - 쓰는 곳마다 한 줄: 노트 PDF · 서식 이름들 · tikz 미리 보기. 줄마다 「다 있음」 또는 빠진 것의 이름을 보인다.
   - 단추 「빠진 것 설치 (N개)」. 누르면 같은 자리에 진행 막대 · 단계 · 마지막 출력 줄이 보인다. 끝나면 결과 한 줄과 다시 찾은 상태를 보인다. 실패하면 오류 글과 「로그 보기」를 보인다.
   - 관리자 권한이 필요하면(MacTeX) 단추 대신 터미널 명령 `sudo tlmgr install …`과 「명령 복사」를 보인다. 앱은 비밀번호를 받지 않는다.
   - 계정 › TeX 줄은 요약(예: 「TinyTeX 2025 · 빠진 것 11개」)과 「설정 › LaTeX에서 설치 ›」 링크만 둔다(12/1 결정 「같은 일을 두 곳에 두지 않는다」, 에이전트 연결 줄과 같은 꼴).
   - 컴파일 오류가 `… .sty' not found` · `… .cls' not found`이면, 화면의 오류 줄 끝에 「설정 › LaTeX에서 설치 ›」 링크를 붙인다. 서버의 컴파일 코드는 고치지 않는다(하지 않을 것).
4. **테스트.** 필요한 것 읽기(서식 · 스타일 · 미리 보기), 파일 → 꾸러미 이름, 설치 권한 판정, 설치 일의 단계와 오류(가짜 `tlmgr`로), 「tlmgr 먼저 업데이트」 한 번 다시 하기, API 계약.
5. **문서.** `STATUS.md` 할 일 한 줄과 이 명세 링크. `.agents/design/design-system-changelog.md`에 새 절의 모양 한 줄.

**정할 것(사용자).**
1. **자리.** 추천은 (가)다.
   - (가) 설정 › LaTeX 맨 위의 「TeX」 절. 서식과 그 서식에 빠진 패키지가 한 화면에 있다.
   - (나) 새 설정 절 「추가 도구」. TeX 말고 다른 도구가 생기면 함께 둔다. 지금은 TeX 하나라 빈 절이 된다.
   - 설정 › 기능(플러그인)은 켜고 끄는 곳이라 설치 단추를 두지 않는다.
2. **TeX가 아예 없을 때.** 추천은 (가)다.
   - (가) 앱이 TinyTeX를 받아 `~/Library/TinyTeX`에 둔다. 관리자 권한이 없어도 되고, 시스템 폴더(`/usr/local/bin` 등)를 건드리지 않는다. 받는 곳은 TinyTeX 공식 배포(rstudio/tinytex-releases)다. 크기는 구현할 때 확인해 화면에 적는다(지금 확인하지 못함). 그다음 서식에 빠진 패키지를 이어서 설치한다.
   - (나) 설치 안내와 MacTeX 받는 쪽 링크만 보인다. 설치는 사용자가 한다.

**완료 조건.**
- 가짜 TeX(빈 PATH · 가짜 `kpsewhich` · 가짜 `tlmgr`)로 테스트가 세 상태를 확인한다: TeX 없음, 빠진 것 있음(쓰는 곳마다 이름), 다 있음.
- 가짜 `tlmgr`로 설치 일의 성공 · 실패 · 「tlmgr 먼저 업데이트」 · 시간 한도가 테스트로 확인된다. 설치 요청은 서버가 고른 꾸러미 이름만 넘긴다.
- 화면 전후 그림(`pnpm shots`)이 「TeX」 절의 상태 셋(빠진 것 있음 · 설치 중 · 관리자 권한 필요)과 계정 › TeX 줄을 보인다.
- Mac에서 앱을 띄워 「TeX」 절이 빠진 패키지 11개를 맞게 보이는지 확인한다. 설치 단추는 누르지 않는다(사용자의 컴퓨터에 설치하는 일이라 사용자가 누른다).
- `pnpm type-check` · `pnpm test`가 통과한다.

**하지 않을 것.**
- 앱이 관리자 권한(`sudo` · 비밀번호 창)으로 무엇을 돌리지 않는다.
- 꾸러미를 지우거나 TeX를 지우는 단추를 두지 않는다.
- 에이전트 도구로 설치를 열지 않는다. 설치는 사용자가 화면에서 누를 때만 한다.
- Windows(MiKTeX)는 지금처럼 안내만 한다. MiKTeX는 컴파일할 때 빠진 패키지를 스스로 받는다.
- 컴파일 코드(`latex.ts` · `noteExport.ts` · `manuscript.ts` · `conceptNotes.ts` · `libraryNotes.ts` · `figures.ts`)를 고치지 않는다. 명세 70 · 73이 바꾸는 중이다.
- 앱 소개(`apps/web/src/about/`)를 고치지 않는다(고정 중). 소개 › 계정의 TeX 설명과 달라지는 곳은 `STATUS.md` 「끝에 볼 것」에 적는다.
- `desktop/src-tauri/src/main.rs`의 PATH를 고치지 않는다. TinyTeX 경로는 서버가 더한다.

**건드릴 영역.** 보호 영역 · 고위험 영역 없음. 바깥 프로그램(`tlmgr` · `kpsewhich`)을 사용자가 누를 때 돌리고, 인터넷(CTAN 미러 · 정할 것 ②의 (가)면 TinyTeX 배포)에서 받는다. 설치한 꾸러미는 git 밖(TeX 폴더)에 남고, 앱은 되돌리지 않는다. 되돌리려면 사용자가 `tlmgr remove`를 쓴다.

**승인.**
