import { stripBlockMeta } from '@rw/core'
import { NOTE_ASSET } from '@rw/core/contract/notes'
import { numberNote, withNoteRefs, type NoteFigure } from './noteNumbers'
import { renderObsidian, withEmbeds, type RenderOptions } from './ObsidianMarkdown'
import { citeKeys } from './citeKeys'
import { t } from './i18n'

/** 편집 중 새로 넣거나 옮긴 인용도 현재 문서에서 처음 나온 순서로 표시한다. */
export function noteRenderOptions(text: string, options: RenderOptions): RenderOptions {
  const keys = citeKeys(withEmbeds(text, options.block))
  return { ...options, cite: (key) => { const at = keys.indexOf(key); return at < 0 ? '?' : String(at + 1) } }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
export const noteInline = (s: string, options: RenderOptions) => renderObsidian(s, options).trim().replace(/^<p>([\s\S]*)<\/p>$/, '$1')

/** 읽기와 편집 미리보기에서 같은 그림·각주 표시를 쓴다. PDF는 편집 중 파일 이름으로 간결하게 보인다. */

/**
 * 그림 문단의 대상: 파일 이름이면 노트 폴더의 그림(없으면 서버가 같은 이름의 라이브러리 그림을 준다),
 * 확장자 없는 이름이면 그림 라이브러리에서 찾는다 (이 프로젝트 전용 먼저, 그다음 공용).
 */
function figureSource(file: string, options: RenderOptions, asset?: (name: string) => string): { src?: string; pdf: boolean; id?: string } {
  if (asset && NOTE_ASSET.test(file)) return { src: asset(file), pdf: /\.pdf$/i.test(file) }
  const lib = options.figure?.(file)
  if (lib) return { src: lib.url, pdf: lib.pdf, id: lib.id }
  return { src: asset?.(file), pdf: /\.pdf$/i.test(file) }
}

export function renderNoteFigure(f: NoteFigure, options: RenderOptions, asset?: (name: string) => string, compact = false): string {
  const { src, pdf, id } = figureSource(f.file, options, asset)
  const media = !src || (compact && pdf) ? `<span class="md-fig-missing">${esc(f.file)}</span>`
    : pdf ? `<canvas class="md-fig-pdf" data-src="${esc(src)}" aria-label="${esc(f.file)}"></canvas>`
      : `<img src="${esc(src)}" alt="${esc(f.file)}">`
  const cap = f.n || f.caption ? `<figcaption>${f.n ? `<b class="md-figno">${t('그림', 'Figure')} ${esc(f.n)}.</b> ` : ''}${noteInline(f.caption, options)}</figcaption>` : ''
  return `<figure class="md-fig" data-file="${esc(f.file)}"${id ? ` data-fig-id="${esc(id)}"` : ''}>${media}${cap}</figure>`
}

export function renderNoteFootnote(text: string, index: number, options: RenderOptions): string {
  return `<sup class="md-fn" title="${esc(noteInline(text, options).replace(/<[^>]*>/g, ''))}">${index + 1}</sup>`
}

/**
 * 노트의 문단만 떼어 그리는 함수 (수정 검토): 인용 번호와 \ref의 번호는 노트 전체(whole)에서 세어, 떼어 그린 글이 본문과 같게 보인다.
 * 절 · 식 · 그림의 번호는 노트 전체를 그릴 때만 단다: 문단만으로 세면 늘 1부터라 노트와 다르다 (12/28)
 */
export function pieceRenderer(whole: string, options: RenderOptions, asset?: (name: string) => string, title?: string): (text: string) => string {
  const labels = new Map<string, string>()
  numberNote(stripBlockMeta(whole.replace(/\r\n/g, '\n')), { displays: [], figures: [], labels }, title)
  return (text) => renderNote(withNoteRefs(text, labels), options, asset, title, whole, text !== whole)
}

/** 원문은 건드리지 않고 문서 전체의 번호를 붙인 뒤 읽기용 HTML만 만든다. title: 본문 첫 줄의 노트 제목은 번호를 달지 않는다. piece: 떼어 낸 문단이라 번호를 달지 않는다 (numberNote) */
export function renderNote(text: string, options: RenderOptions, asset?: (name: string) => string, title?: string, whole = text, piece = false): string {
  options = { ...noteRenderOptions(whole, options), ...(asset && { picture: (src: string) => (NOTE_ASSET.test(src) && !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(src) ? asset(src) : undefined) }) }
  // 블록의 이름표를 먼저 뺀다: 숨긴 메모를 줄째로 빼면 위아래 블록이 하나로 붙는다
  const r = numberNote(stripBlockMeta(text.replace(/\r\n/g, '\n')), undefined, title, piece)
  const figure = (k: string) => r.figures[Number(k)] ? renderNoteFigure(r.figures[Number(k)]!, options, asset) : ''
  let html = renderObsidian(r.text, options)
    .replace(/<p>\u0003F(\d+)\u0003<\/p>/g, (_, k: string) => figure(k))
    .replace(/\u0003F(\d+)\u0003/g, (_, k: string) => figure(k))
    .replace(/\u0003N(\d+)\u0003/g, (_, k: string) => renderNoteFootnote(r.footnotes[Number(k)] ?? '', Number(k), options))
  // 앱이 붙인 절 번호는 원문에 없어서 따로 감싼다: 기록이 고른 글을 원문에서 찾을 때 뺀다(recordMarks, 10/19 "제목을 골라도 메뉴가 안 뜸")
  // 번호는 차례대로 맞춰 본다: 인용 안 제목 · 날 HTML 제목처럼 그려지지만 번호를 세지 않은 제목이 있어도 그 뒤 제목이 밀리지 않게
  const numbers = r.headingNumbers.filter((n): n is string => !!n)
  let next = 0
  html = html.replace(/(<h[1-6][^>]*>)([^<]*)/g, (whole: string, tag: string, rest: string) => {
    const n = numbers[next]
    if (!n || !rest.startsWith(`${n} `)) return whole
    next++
    return `${tag}<span class="md-secno">${n}</span>${rest.slice(n.length)}`
  })
  if (r.footnotes.length) html += `<ol class="md-fns">${r.footnotes.map((f) => `<li>${noteInline(f, options)}</li>`).join('')}</ol>`
  return html
}
