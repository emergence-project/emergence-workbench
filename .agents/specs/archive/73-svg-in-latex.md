---
area: [노트, 자료]
goal: 없음
summary: "노트에 넣은 svg와 tikz 그림이 PDF와 미리 보기에 실제 모양으로 나옵니다."
---
# 73 LaTeX 컴파일에서 svg를 실제 그림으로 넣는다

**목표.** 노트에 넣은 작업물 라이브러리의 그림이 PDF와 미리 보기에 실제 모양으로 나온다.

- svg 그림은 LaTeX 컴파일 · 내보내기에서 이름 상자(`\fbox{\texttt{이름}}`) 대신 그림으로 들어간다.
- tikz 그림 미리 보기는 라이브러리의 공용 서식(`preamble/*.tex`)을 불러, 서식의 기호(예: `\ket`)를 쓴 tikz도 그려진다.

**지금 모양(근거).**
- `apps/server/src/figureEmbeds.ts`의 `library()`는 svg면 `box(name)`을 돌려준다. 컴파일(`routes/manuscript.ts`)과 zip 내보내기(`noteExport.ts`)가 이 함수를 함께 쓴다.
- `apps/server/src/figures.ts`의 `tikzDocument()`는 `standalone` 머리에 `amsmath,amssymb`와 tikz 라이브러리만 넣는다. 공용 서식은 라이브러리 노트 컴파일(`compileLibraryNote`)만 불러온다.

**바꿀 것.**
1. **svg → PDF 변환.** 새 파일 `apps/server/src/svgPdf.ts`가 svg 바이트를 PDF 바이트로 바꾼다.
   - 방식: 순수 JS 라이브러리 `pdfkit` + `svg-to-pdfkit`(둘 다 MIT). 벡터 그대로 옮긴다. 바깥 프로그램(inkscape · rsvg-convert)에 기대지 않는다. 이 맥에는 둘 다 없다.
   - 동기로 돈다. `doc.end()` 뒤 `doc.read()`로 바이트를 바로 받는 것을 시험했다(스크래치 시험, 1.5 KB PDF). 그래서 `figureEmbedResolver`의 동기 모양을 바꾸지 않는다.
2. **`figureEmbeds.ts`.** svg면 변환한 PDF를 `figure-library-svg/<범위>/<확장자 뺀 이름>.pdf`로 `files`에 더하고 `\includegraphics[width=…]{…}`로 그린다.
   - 원본 svg는 지금처럼 zip 내보내기에만 담는다.
   - 변환에 실패한 svg만 지금처럼 이름 상자로 두고 `svg` 목록에 남긴다. 그러면 내보내기 README의 기존 안내(「PDF로 바꿔 넣으세요」)가 실패한 것에만 나온다. `noteExport.ts`는 고치지 않는다.
3. **tikz 미리 보기(`figures.ts`).** `tikzDocument`가 공용 서식 파일을 `listLibraryPreambles` 차례(맨 앞 → 뒤쪽)로 `\input` 한다.
   - 캐시 해시에 서식 글과 엔진을 넣어, 서식을 고치면 미리 보기를 다시 만든다.
   - 엔진은 정할 것 ②를 따른다.
   - `\documentclass`가 있는 tikz 원본은 지금처럼 그대로 둔다.
4. **테스트.** `svgPdf` 단위 테스트, `figureEmbeds.test.ts` · `figureCompile.test.ts`(svg가 이름 상자 대신 그림), `figures.test.ts`(서식 `\input`과 캐시 해시).
5. **문서.** `docs/repo-format.md` §8의 svg · tikz 줄, `STATUS.md` 할 일 한 줄과 이 명세 링크.

**정할 것(사용자).**
1. **svg 변환 방식.** 추천은 (가)다.
   - (가) `pdfkit` + `svg-to-pdfkit`: 벡터. 순수 JS라 설치판 서명 일이 늘지 않는다. 의존성 약 15 MB(글꼴 자료 포함).
   - (나) `@resvg/resvg-js`로 PNG(300 dpi): 시스템 글꼴로 한글도 그린다. 래스터이고 네이티브 부품이라 설치판에 서명할 파일이 는다.
2. **tikz 미리 보기 엔진.** 추천은 (나)다.
   - (가) 지금처럼 `latex`(DVI). 공용 서식에 `fontspec`처럼 XeLaTeX 전용 줄이 있으면 미리 보기가 모두 깨진다.
   - (나) 설정의 컴파일 엔진과 같게: pdflatex → `latex`, xelatex → `xelatex -no-pdf`(XDV), lualatex → `lualatex --output-format=dvi`. 그다음은 지금처럼 `dvisvgm`. 미리 보기가 PDF와 같은 글꼴 · 서식으로 나온다.

**완료 조건.**
- 라이브러리 svg를 `![[이름]]`으로 넣은 노트를 컴파일하면 main/본문 tex에 `\includegraphics{figure-library-svg/…pdf}`가 들어가고, 빌드 폴더에 그 PDF가 있다. 테스트가 확인한다.
- 실제 TeX로 예제 노트(svg 하나)를 컴파일해 PDF에 그림이 보인다. 그림을 사용자에게 보인다.
- 망가진 svg는 이름 상자로 남고 내보내기 README에 이름이 나온다.
- 공용 서식에만 있는 기호를 쓴 tikz의 미리 보기 문서에 서식 `\input`이 있고, 서식을 고치면 캐시 경로가 바뀐다. 테스트가 확인한다.
- `pnpm type-check` · `pnpm test`가 통과한다. 화면은 바꾸지 않으므로 `pnpm shots`는 돌리지 않는다.

**하지 않을 것.**
- 개념노트 · 프로젝트 노트 코드(`conceptNotes.ts` · `libraryNotes.ts` · `latex.ts` · `noteExport.ts` · `manuscript.ts` · `routes/manuscript.ts` · `routes/library.ts`)를 고치지 않는다. 명세 70이 바꾸는 중이다.
- 컴파일 쪽 tikz에 공용 서식을 넣지 않는다(컴파일은 노트 서식을 따른다).
- svg 안 글자의 글꼴을 고르지 않는다. (가)를 고르면 svg의 `<text>`는 PDF 기본 글꼴로 그려지고, 한글 글자는 깨질 수 있다. matplotlib 기본 svg처럼 글자를 선으로 저장한 그림은 괜찮다. 깨지는 일이 실제로 보이면 따로 명세를 쓴다.
- 앱 소개(`apps/web/src/about/`)를 고치지 않는다(고정 중). 소개와 달라지는 곳이 생기면 알린다.

**건드릴 영역.** 보호 영역 · 고위험 영역 없음. 서버 의존성(`apps/server/package.json` · `pnpm-lock.yaml`)을 더한다. 설치판 계약(`.agents/reference/release-contract.md`)에 맞게 묶이는지 `scripts/bundle-app.mjs`로 확인한다.

**승인.** 2026-12-12 「승인」 (정할 것은 추천대로: ① (가) pdfkit + svg-to-pdfkit, ② (나) 컴파일 엔진과 같게)

끝: 2026-12-22 · 이룸 · #1202
