// 문서 카드 미리보기의 그린 모습 (DocCard.tsx, 11/30 피드백 「텍스트가 아니라 렌더링 된 모습으로」). 테스트: docPreviewHtml.test.ts
// Markdown 원문 앞부분을 문서를 열었을 때와 같은 렌더러(개념노트 renderObsidian · 노트 renderNote)로 그린 HTML. 카드는 이것을 줄여서 보인다.
import { renderObsidian, type RenderOptions } from './ObsidianMarkdown'
import { renderNote } from './noteRender'

/** 미리보기에 그리는 원문의 줄 수 · 글자 수 (카드 위 칸이 이보다 많이 보이지 않는다) */
const HEAD_LINES = 40
const HEAD_CHARS = 2400

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * 그릴 원문 앞부분: 머리말(--- … ---)과 맨 앞의 같은 제목 줄(# 제목)은 뺀다(카드 아래에 제목이 따로 있다).
 * 줄 끝에서 자르고, 따로 선 수식 `$$` 한가운데서 잘렸으면 그 수식 앞에서 자른다.
 */
export function previewHead(src: string, title?: string): string {
  let s = src.replace(/\r\n?/g, '\n')
  if (s.startsWith('---\n')) { const end = s.indexOf('\n---', 3); if (end >= 0) { const nl = s.indexOf('\n', end + 4); s = nl >= 0 ? s.slice(nl + 1) : '' } }
  s = s.replace(/^\s*\n/, '')
  const first = /^#{1,6}[ \t]+(.*)(\n|$)/.exec(s)
  if (title && first && same(first[1]!, title)) s = s.slice(first[0].length)
  const lines = s.split('\n')
  const cut = lines.length > HEAD_LINES || s.length > HEAD_CHARS
  let head = lines.slice(0, HEAD_LINES).join('\n')
  if (head.length > HEAD_CHARS) head = head.slice(0, head.lastIndexOf('\n', HEAD_CHARS) > 0 ? head.lastIndexOf('\n', HEAD_CHARS) : HEAD_CHARS)
  if (cut && (head.match(/\$\$/g) ?? []).length % 2 === 1) head = head.slice(0, head.lastIndexOf('$$'))
  return head.trim()
}

/**
 * 원문 → 미리보기 HTML. numbered면 노트처럼(식 · 절 · 그림 번호, 각주) 그린다.
 * 미리보기는 누르는 곳이 아니다: 링크 · 포커스 · id를 걷어 내고(같은 id가 열린 문서와 겹치지 않게), 그리지 않는 PDF 그림 자리는 뺀다.
 */
export function docPreviewHtml(src: string, opts: { title?: string; numbered?: boolean; options?: RenderOptions } = {}): string {
  const head = previewHead(src, opts.title)
  if (!head) return ''
  const html = opts.numbered ? renderNote(head, opts.options ?? {}) : renderObsidian(head, opts.options)
  return html
    .replace(/<canvas\b[^>]*><\/canvas>/g, '')
    .replace(/<a\b([^>]*)>/g, (_m, attrs: string) => `<span${attrs.replace(/\s(href|target|rel)="[^"]*"/g, '')}>`).replace(/<\/a>/g, '</span>')
    .replace(/\s(tabindex|role|id)="[^"]*"/g, '')
    .replace(/<img\b/g, '<img loading="lazy" draggable="false"')
}
