import { c } from '../code'
import type { AboutSection } from '../types'

// 소개 › notes › 인용. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '인용', prs: [128, 373],
  items: [
    { text: <>Markdown 노트는 {c('[@키]')}, LaTeX 원고·노트는 {c('\\cite{키}')}로 인용하고 항목은 {c('references.bib')}에 둡니다({c('[@키]')}는 PDF에서 {c('\\cite')}가 됩니다). 프로젝트 bib에 없는 키는 공유 라이브러리의 {c('references.bib')}에서 찾습니다. 참고문헌 절은 컴파일할 때 인용한 것만 골라 PDF에 붙고(라이브러리에서 찾은 항목은 {c('library-refs.bib')}로 뽑아 넣습니다), 어디에도 없는 키는 PDF에 [?]로 남고, 프로젝트의 노트 · 원고 컴파일에서는 앱이 따로 경고하지 않습니다(12/2 확인. 지식 라이브러리의 노트를 컴파일할 때만 라이브러리 {c('references.bib')}에 없는 키를 경고합니다).</> },
    { text: <>읽는 본문 맨 아래 "인용한 논문 N · 파일 이름에서"를 펼치면 그 노트가 인용한 논문이 나옵니다. 본문과 함께 스크롤하고, 펼쳤는지는 노트마다 기억합니다. LaTeX에서는 편집기 아래에 있고 위 경계를 끌어 높이를 바꿉니다. 여기서 arXiv PDF를 받거나 문헌노트를 만듭니다(행동은 작은 테두리 버튼, 11/29). PDF도 arXiv 번호도 없으면 DOI가 있을 때 「출판사에서 보기」, 없을 때 「Scholar에서 찾기」로 PDF를 찾아갑니다(11/5). 문헌노트는 공유 라이브러리 {c('papers/<인용 키>.md')}에 Markdown으로 생기고(11/5, 전에는 LaTeX), 개념노트처럼 읽기 화면에서 연필로 고칩니다. 예전 {c('.tex')} 문헌노트는 그대로 열립니다. 공유 라이브러리의 논문은 "라이브러리에서 열기"로 논문 라이브러리에서 엽니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Citations',
  items: [
    { text: <>Cite with {c('[@key]')} in Markdown notes and {c('\\cite{key}')} in LaTeX manuscripts and notes, and keep entries in {c('references.bib')} ({c('[@key]')} becomes {c('\\cite')} in the PDF). Keys not in the project bib are looked up in the shared library's {c('references.bib')}. At compile time the references section includes only what was cited (entries found in the library are copied into {c('library-refs.bib')}), Keys found nowhere show as [?] in the PDF, and compiling a project's note or manuscript gives no separate warning from the app (checked 12/2; only compiling a note in the knowledge library warns about keys missing from the library's {c('references.bib')}).</> },
    { text: <>At the bottom of the reading body, expand "Cited papers N · from file name" to see the papers the note cites. It scrolls with the body, and whether it is expanded is remembered per note. In LaTeX it sits below the editor, and you drag its top edge to change the height. From here you download the arXiv PDF or make a literature note (the actions are small bordered buttons, 11/29). When there is no PDF and no arXiv number, "View at publisher" (with a DOI) or "Find on Scholar" (without one) takes you to the PDF (11/5). A literature note is made in Markdown at {c('papers/<cite key>.md')} in the shared library (11/5; LaTeX before), and is edited from its reading view with the pencil like a concept note. Older {c('.tex')} literature notes still open as before. Papers from the shared library open in the paper library with "Open in the library".</> },
  ],
}
