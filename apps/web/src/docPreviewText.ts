// 문서 카드 미리보기의 글 (DocCard.tsx, 11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A). 테스트: docPreviewText.test.ts
// 노트 · 개념노트의 원문 앞부분을 표시 없는 글로 바꾼다. 수식은 원문 그대로 두되 모두 한 줄 `$…$`로 모은다(카드가 KaTeX로 그린다). 문단은 줄바꿈으로 남긴다.

/** 미리보기에 넣는 글자 수 (카드 위 칸이 이보다 많이 보이지 않는다) */
export const PREVIEW_CHARS = 400

/** 원문 형식: 적지 않으면 글을 보고 고른다(\section · \begin 같은 명령이 있고 Markdown 제목이 없으면 LaTeX) */
export type PreviewFormat = 'md' | 'tex'

export function guessFormat(src: string): PreviewFormat {
  if (/^#{1,6}\s/m.test(src)) return 'md'
  return /\\(documentclass|section|subsection|chapter|paragraph|begin|cite|emph|textbf|label)\b/.test(src) ? 'tex' : 'md'
}

/**
 * 원문 → 미리보기 글. title을 주면 맨 앞의 같은 제목 줄(# 제목 · \section{제목})은 뺀다(카드 아래에 제목이 따로 있다).
 * 빈 줄 여럿은 하나로, 줄 안의 공백은 하나로 줄인다. limit 글자에서 자르고 …를 붙인다.
 */
export function docPreviewText(src: string, opts: { format?: PreviewFormat; title?: string; limit?: number } = {}): string {
  const limit = opts.limit ?? PREVIEW_CHARS
  // 넉넉히 앞부분만 본다 (긴 노트 전체를 정규식으로 훑지 않게)
  let s = src.replace(/\r\n?/g, '\n')
  // 머리말(--- … ---)과 LaTeX 서문은 자르기 전에 걷어 낸다: 머리말이 길면 잘린 YAML이 미리보기로 보였다 (11/30 검토)
  if (s.startsWith('---\n')) { const end = s.indexOf('\n---', 3); if (end >= 0) { const nl = s.indexOf('\n', end + 4); s = nl >= 0 ? s.slice(nl + 1) : '' } }
  const body = s.indexOf('\\begin{document}')
  if (body > 0) s = s.slice(body) // \begin{document}는 남긴다: 뒤의 fromTex가 \end{document}에서 끊는다
  s = s.slice(0, limit * 6)
  const format = opts.format ?? guessFormat(s)
  s = format === 'tex' ? fromTex(s) : fromMarkdown(s)
  const lines = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim())
  // 맨 앞 빈 줄과 같은 제목 줄을 뺀다
  while (lines.length && !lines[0]) lines.shift()
  if (opts.title && lines.length && same(lines[0]!, opts.title)) lines.shift()
  const out: string[] = []
  for (const l of lines) {
    if (!l && (!out.length || !out[out.length - 1])) continue
    out.push(l)
  }
  while (out.length && !out[out.length - 1]) out.pop()
  const text = out.join('\n')
  if (text.length <= limit) return text
  let cut = text.slice(0, limit)
  // 수식 한가운데서 잘렸으면(짝이 안 맞는 $) 그 수식 앞에서 자른다
  if ((cut.match(/\$/g) ?? []).length % 2 === 1) cut = cut.slice(0, cut.lastIndexOf('$'))
  return `${cut.trimEnd()}…`
}

/** 마크다운 글을 표시 없는 한 줄로 (홈의 프로젝트 설명, 12/23). 수식은 `$…$`로 남는다 */
export const oneLineText = (src: string): string => docPreviewText(src, { format: 'md' }).replace(/\s*\n\s*/g, ' ')

/** 수식 하나를 한 줄`$…$`로 (줄바꿈은 빈칸으로) */
const inline = (tex: string) => `$${tex.trim().replace(/\s*\n\s*/g, ' ')}$`
/** 따로 선 수식도 한 줄 `$…$` (원문에서 제 줄에 있으면 그대로 제 줄) */
const display = inline

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function fromMarkdown(s: string): string {
  return s
    // 머리말 (--- … ---)
    .replace(/^---\n[\s\S]*?\n---[ \t]*(\n|$)/, '')
    // 따로 선 수식 $$…$$ · \[…\]
    .replace(/\$\$([\s\S]*?)\$\$/g, (_m, x: string) => display(x))
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, x: string) => display(x))
    // HTML 주석 · 태그
    .replace(/<!--[\s\S]*?(-->|$)/g, '')
    .replace(/<\/?[a-zA-Z][^>\n]*>/g, '')
    // 코드 울타리: 울타리 줄만 빼고 안은 남긴다
    .replace(/^[ \t]*(```|~~~).*$/gm, '')
    // 그림 ![설명](주소) · ![[그림]]은 뺀다
    .replace(/!\[\[[^\]\n]*\]\]/g, '')
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, '')
    // 링크 [글](주소) → 글, [[이름|글]] → 글, [[이름]] → 이름
    .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/\[\[([^\]|\n]*)\|([^\]\n]*)\]\]/g, '$2')
    .replace(/\[\[([^\]\n]*)\]\]/g, '$1')
    // 인용 [@키] · [@키, 쪽]은 뺀다
    .replace(/\s?\[@[^\]\n]*\]/g, '')
    // 줄 앞 표시: 제목 #, 인용 >, 목록 - * + 1., 할 일 상자, 표의 구분 줄
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*(>[ \t]?)+/gm, '')
    .replace(/^[ \t]*([-*+]|\d+[.)])[ \t]+(\[[ xX]\][ \t]+)?/gm, '')
    .replace(/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/gm, '')
    .replace(/^[ \t]*([-*_][ \t]*){3,}$/gm, '')
    // 강조 · 줄긋기 · 인라인 코드 표시 (수식 $…$ 안의 *는 건드리지 않게 글자 앞뒤가 붙은 것만)
    .replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*$\\])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w_$\\])_(?=\S)([^_\n]*?\S)_(?![\w_])/g, '$1$2')
    .replace(/~~(?=\S)([^\n]*?\S)~~/g, '$1')
    .replace(/`([^`\n]*)`/g, '$1')
}

/** 글자를 그대로 두는 명령 (\emph{글} → 글) */
const KEEP_ARG = /\\(emph|textbf|textit|textrm|textsf|texttt|underline|text|mbox|section|subsection|subsubsection|chapter|paragraph|subparagraph|title|caption|footnote)\*?(\[[^\]]*\])?\{([^{}]*)\}/g
/** 글자째 빼는 명령 (\label{…} · \cite{…} …) */
const DROP_ARG = /[~ ]?\\(label|cite[tp]?|citep|citet|ref|eqref|autoref|cref|Cref|pageref|input|include|includegraphics|usepackage|documentclass|bibliography|bibliographystyle|newcommand|renewcommand|DeclareMathOperator|setlength|vspace|hspace)\*?(\[[^\]]*\])*(\{[^{}]*\})*/g

function fromTex(s: string): string {
  // \begin{document}가 있으면 그 뒤만, \end{document}에서 끝
  const begin = s.indexOf('\\begin{document}')
  if (begin >= 0) s = s.slice(begin + '\\begin{document}'.length)
  const end = s.indexOf('\\end{document}')
  if (end >= 0) s = s.slice(0, end)
  // 수식 구간($…$, $$…$$, \[…\], 수식 환경)은 원문 그대로 두고 나머지만 고친다
  const parts = s.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\[[\s\S]*?\\\]|\\begin\{(?:equation|align|gather|multline)\*?\}[\s\S]*?\\end\{(?:equation|align|gather|multline)\*?\})/)
  return parts.map((p, i) => (i % 2 === 1 ? texMath(p) : texText(p))).join('')
}

/** LaTeX 수식 구간 → `$…$` (여러 줄 정렬은 KaTeX가 그리는 aligned로) */
function texMath(p: string): string {
  if (p.startsWith('$$') || p.startsWith('\\[')) return display(p.slice(2, -2))
  if (p.startsWith('$')) return p
  const m = /^\\begin\{(\w+)\*?\}([\s\S]*)\\end\{\w+\*?\}$/.exec(p)
  if (!m) return p
  const body = m[2]!.replace(/\\(label|nonumber|notag)(\{[^{}]*\})?/g, '')
  return display(m[1] === 'align' ? `\\begin{aligned}${body.trim()}\\end{aligned}` : body)
}

function texText(s: string): string {
  // 주석 (\%는 글자)
  s = s.replace(/(^|[^\\])%.*$/gm, '$1')
  // 제목 명령은 제 줄에
  s = s.replace(/\\(section|subsection|subsubsection|chapter|paragraph)\*?(\[[^\]]*\])?\{([^{}]*)\}/g, '\n$3\n')
  for (let i = 0; i < 3; i++) s = s.replace(KEEP_ARG, '$3')
  s = s.replace(DROP_ARG, '')
  return s
    // 환경 머리 · 꼬리, 목록의 \item
    .replace(/\\(begin|end)\{[^}]*\}(\[[^\]]*\])?/g, '\n')
    .replace(/\\item\s*(\[[^\]]*\])?/g, '')
    // 남은 인자 없는 명령 (\maketitle, \noindent, \\ …)
    .replace(/\\\\/g, '\n')
    .replace(/\\[a-zA-Z]+\*?/g, '')
    .replace(/\\([%&#_{}$])/g, '$1')
    .replace(/~/g, ' ')
    .replace(/[{}]/g, '')
}
