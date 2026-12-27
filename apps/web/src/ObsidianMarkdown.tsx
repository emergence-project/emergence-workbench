import katex from 'katex'
import 'katex/dist/katex.min.css'
import MarkdownIt from 'markdown-it'
import { blockEmbeds, blockHead, claimRefOf, type ClaimRef, blockKindName, blockMarkdown, blockRefNote, expandBlockEmbeds, stripBlockMeta, type PlacedBlock } from '@rw/core'
import { useMemo, useRef } from 'react'
import { useRecordPaint } from './recordPaint'
import { useFigureZoom } from './figureZoom'
import { t } from './i18n'
import { conceptLinkHtml, linkChipClass } from './linkMark'
import { findOutputMentions, outputChipHtml } from './outputMention'

/**
 * Study(Obsidian) 노트를 Obsidian에서처럼 그린다 (읽기만).
 * - 수식: $…$, $$…$$ (여러 줄, align 등 환경 포함. 콜아웃 안의 "> "는 떼고 계산)
 * - [[대상|별칭]] 위키링크, ![[그림.png|500]] 그림(이름으로 Study 안에서 찾음), ==강조==
 * - 콜아웃: > [!note] 제목 → 상자
 * - 블록: > [!theorem] 제목 → 띠와 글 (core note-blocks.ts, 명세 123). 참조 · 태그 · 이름표는 숨긴다
 * - 끼워 넣은 블록: 한 줄에 혼자 있는 ![[노트#^이름표]] → 원래 블록의 글과 원래 노트 이름
 * 마크다운 해석 전에 수식·링크를 자리표시로 떼어 두었다가, 해석한 HTML에 되돌려 넣는다 (마크다운이 \ · _ · * 를 망가뜨리지 않게).
 */
const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false })
// 앞에 https://가 없는 말은 링크로 만들지 않는다: 글 속의 파일 이름(`AGENTS.md`)이 웹 주소로 이어졌다 (명세 133). https:// 주소와 메일 주소는 그대로 이어진다
md.linkify.set({ fuzzyLink: false })

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const IMAGE = /\.(png|jpe?g|gif|svg|webp)$/i

/** 그리는 방법 (개념노트용): 기호 모음(KaTeX macros)과 그림 주소 */
export interface RenderOptions {
  macros?: Record<string, string>
  assetUrl?(name: string): string
  /** 본문 인용 [@키; @키]의 번호 (개념노트: 그 노트에서 처음 나온 순서). 없으면 글 그대로 */
  cite?(key: string): string
  /** 인용에 마우스를 올렸을 때 보일 글 (저자·연도·제목) */
  citeTitle?(key: string): string
  /** ![[이름]]이 그림 라이브러리의 그림이면 그 주소 (figureEmbed.ts). PDF 그림은 노트 화면이 첫 쪽을 그린다 */
  figure?(name: string): { url: string; pdf: boolean; id?: string } | undefined
  /** 저장소 파일 미리 보기: 글에 적힌 그림 경로(![설명](경로) · ![[경로]])의 주소. 없으면(저장소 밖) 이름만 보인다. 주면 그림만 있는 문단은 설명을 단 그림이 된다 */
  image?(src: string): string | undefined
  /** 연구노트: 그림 문단이 아닌 ![설명](경로)(문장 속 그림 · 이름에 빈칸이 있는 그림)의 주소. ![[이름]]은 바꾸지 않는다 */
  picture?(src: string): string | undefined
  /** picture와 함께: 그림만 있는 문단에 설명을 아래에 달고, 그리지 못하는 PDF는 파일 이름으로 보인다 (수정 검토의 바뀐 문단) */
  caption?: boolean
  /** 끼워 넣은 블록의 원래 블록 (연구노트, 명세 123). 없으면 null, 아직 읽는 중이면 undefined */
  block?(ref: string): PlacedBlock | null | undefined
  /** 있는 작업물의 이름 (연구노트). 주면 글 속 작업물 경로를 이름 칩으로 그린다 (outputMention.ts) */
  output?(id: string): string | undefined
  /** `…` 하나 전체가 저장소의 파일 경로나 커밋 번호면 그 링크의 HTML (연구노트 읽기 화면, noteRefs.ts). 없으면 코드 글씨 그대로 */
  code?(text: string): string | undefined
  /** [글](주소)의 주소를 바꾼다 (앱 문서의 글 사이 링크, 연구노트의 상대 경로 noteLinks.ts). 없거나 undefined면 적힌 그대로, null이면 링크가 아닌 글로. doc = 끼워 넣은 블록이면 그 블록이 있는 노트 */
  href?(href: string, doc?: string): string | null | undefined
  /** 목록 항목 하나 (앱 문서의 완료 조건): 항목의 글을 받아 앞뒤에 붙일 HTML과, 앞에서 뺄 글자 수를 준다 */
  item?(text: string): { before?: string; after?: string; cut?: number } | undefined
  /** 출처 링크 (명세 109)를 누르면 갈 주소. 없으면 링크의 글만 보인다 */
  claimHref?(ref: ClaimRef): string
  /** 출처 링크 뒤에 붙일 주의 태그의 글. 없으면 붙이지 않는다 */
  claimCaution?(ref: ClaimRef): string | undefined
}

/** Pandoc 꼴 인용: [@a], [@a; @b], [see @a, p. 3]. 뒤에 (가 오면 링크라서 아님 */
export const CITE = /(?<!\\)\[((?:[^\[\]]*?(?:(?<=\[)|[\s;])-?@[A-Za-z0-9_:.\-]*[A-Za-z0-9_][^\[\]]*?)+)\](?!\()/g
/** "1, 3, 4, 5" → "1, 3–5" (숫자가 아니면 그대로) */
export function citeNumbers(labels: string[]): string {
  const nums = labels.map(Number)
  if (nums.some((n) => !Number.isInteger(n))) return labels.join(', ')
  const sorted = [...new Set(nums)].sort((a, b) => a - b)
  const out: string[] = []
  for (let i = 0; i < sorted.length; i++) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++
    out.push(j - i >= 2 ? `${sorted[i]}–${sorted[j]}` : sorted.slice(i, j + 1).join(', '))
    i = j
  }
  return out.join(', ')
}
export const citeKeys = (inner: string) => [...inner.matchAll(/(?:^|[\s;])-?@([A-Za-z0-9_:.\-]*[A-Za-z0-9_])/g)].map((m) => m[1]!)

const studyAsset = (name: string) => `/api/study/asset?name=${encodeURIComponent(name)}`

export function renderObsidian(src: string, opts: RenderOptions = {}): string {
  // KaTeX는 macros 객체에 \gdef를 적어 넣을 수 있어 수식마다 새로 복사한다
  const k = (tex: string, displayMode: boolean) => katex.renderToString(tex, { displayMode, throwOnError: false, ...(opts.macros && { macros: { ...opts.macros } }) })
  const asset = opts.assetUrl ?? studyAsset
  const slots: string[] = []
  /** 자리표시마다 태그 없는 글: 그림 설명(alt)처럼 HTML이 들어갈 수 없는 자리에 쓴다 */
  const plains: string[] = []
  const hold = (html: string, plain = '') => { plains.push(plain); return `\u0001${slots.push(html) - 1}\u0001` }

  let text = stripBlockMeta(src.replace(/\r\n/g, '\n'))
  if (opts.block) {
    const embeds = blockEmbeds(text).map((e, n) => ({ ...e, html: embedHtml(e.ref, n, opts) }))
    for (const e of embeds.reverse()) if (e.html) text = `${text.slice(0, e.from)}\n${hold(e.html)}\n${text.slice(e.to)}`
  }
  // 코드 블록은 그대로 둔다 (그 안의 $·[[ ]]는 바꾸지 않게)
  text = text.replace(/```[\s\S]*?```/g, (m) => hold(md.render(m)))
  // 표시 수식 $$…$$ — 콜아웃 안이면 줄 앞 "> "를 뗀다
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) =>
    hold(k(tex.replace(/^\s*>\s?/gm, '').trim(), true), tex.trim()))
  // 글 속 수식 $…$ (한 줄 안, 앞뒤가 공백이 아닌 것)
  text = text.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_, tex: string) => hold(k(tex, false), tex))
  // ![[그림|폭]] 과 [[대상#절|별칭]]
  text = text.replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, name: string, opt?: string) => {
    const file = name.trim()
    const width = opt && /(\d+)/.exec(opt)?.[1]
    const style = width ? ` style="max-width:min(100%,${width}px)"` : ''
    const fig = opts.figure?.(file)
    const figId = fig?.id ? ` data-fig-id="${esc(fig.id)}"` : ''
    if (fig) return hold(fig.pdf ? `<canvas class="md-fig-pdf ob-fig" data-src="${esc(fig.url)}" aria-label="${esc(file)}"${figId}${style}></canvas>` : `<img class="ob-img ob-fig" src="${esc(fig.url)}" alt="${esc(file)}"${figId}${style}>`)
    if (!IMAGE.test(file)) return hold(`<span class="ob-embed" title="${esc(file)}">↪ ${esc(file)}</span>`)
    const url = opts.image ? opts.image(file.split('/').map(encodeURIComponent).join('/')) : asset(file)
    return hold(url === undefined ? missing(file) : `<img class="ob-img" src="${esc(url)}" alt="${esc(file)}"${style}>`)
  })
  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, target: string, alias?: string) => {
    const name = (alias ?? target).trim().replace(/#.*$/, (h) => (alias ? '' : ` › ${h.slice(1)}`))
    return hold(conceptLinkHtml(name, `class="ob-link app-link ${linkChipClass('concept')}" role="link" tabindex="0" title="${esc(target.trim())}"`), name)
  })
  if (opts.output) for (const m of findOutputMentions(text, opts.output).reverse()) {
    text = text.slice(0, m.from) + hold(outputChipHtml(m, m.label && md.renderInline(m.label)), m.label ?? m.name) + text.slice(m.to)
  }
  const cite = opts.cite
  if (cite) text = text.replace(CITE, (whole, inner: string) => {
    const keys = citeKeys(inner)
    if (!keys.length) return whole
    // 쪽수 등 꼬리말: [@a, p. 3] → [1, p. 3]
    const tail = /,\s*([^;@]*\S)\s*$/.exec(inner.replace(/.*@[A-Za-z0-9_:.\-]*[A-Za-z0-9_]/, ''))?.[1]
    return hold(`<a class="ob-cite" href="#" data-keys="${esc(keys.join(' '))}" title="${esc(keys.map((k) => opts.citeTitle?.(k) ?? k).join('\n'))}">[${esc(citeNumbers(keys.map(cite)))}${tail ? `, ${esc(tail)}` : ''}]</a>`, whole)
  })
  text = text.replace(/==([^=\n]+)==/g, (_, t: string) => hold(`<mark>${md.renderInline(t)}</mark>`, t))

  // 증명은 접어 둔다 (10/4 17:09): "**증명.**"·"*Proof.*"로 시작하는 문단부터 □·∎로 끝나는 문단(또는 다음 제목 앞)까지
  const tokens = md.parse(text, {})
  drawImages(tokens, opts, (s) => { for (let i = 0; i < 3; i++) s = s.replace(/\u0001(\d+)\u0001/g, (_, n: string) => plains[Number(n)] ?? ''); return s })
  foldProofs(tokens, (s) => s.replace(/\u0001(\d+)\u0001/g, (_, n: string) => slots[Number(n)] ?? ''))
  drawBlocks(tokens)
  drawCode(tokens, opts.code)
  drawClaims(tokens, opts)
  drawLinks(tokens, opts.href)
  drawItems(tokens, opts.item)
  let html = md.renderer.render(tokens, md.options, {})
  // 콜아웃: <blockquote><p>[!type] 제목<br> …  또는  <blockquote><p>[!type] 제목</p>
  html = html.replace(/<blockquote>\s*<p>\[!(\w+)\]([+-]?)[ \t]*([^<\n]*)(<br>\n?|<\/p>)/g, (_, type: string, _fold: string, title: string, end: string) =>
    `<blockquote class="ob-callout" data-type="${esc(type.toLowerCase())}"><div class="ob-callout-title">${title.trim() || esc(type)}</div>${end.startsWith('<br') ? '<p>' : ''}`)
  // 끼워 넣은 블록은 문단이 아니다
  html = html.replace(/<p>\u0001(\d+)\u0001<\/p>/g, (whole, n: string) => (slots[Number(n)]!.startsWith('<section') ? slots[Number(n)]! : whole))
  // 자리표시를 되돌린다 (자리표시 안에 또 자리표시가 있을 수 있어 몇 번)
  for (let i = 0; i < 3 && html.includes('\u0001'); i++) html = html.replace(/\u0001(\d+)\u0001/g, (_, n: string) => slots[Number(n)] ?? '')
  return html
}

/** 끼워 넣은 블록 하나: 원래 블록과 같은 모양에, 띠 오른쪽에 원래 노트 이름을 단다. data-embed는 글에서 몇째 끼워 넣기인지 */
function embedHtml(ref: string, n: number, opts: RenderOptions): string | null {
  const b = opts.block!(ref)
  if (b === undefined) return null
  const at = `data-embed="${n}" data-ref="${esc(ref)}"`
  if (!b) return `<section class="nb nb-gone" ${at}><div class="nb-body">${t('블록을 찾을 수 없음', 'Block not found')} <span class="muted">${esc(blockRefNote(ref))}</span></div></section>`
  // 식 이름은 원래 노트의 것이라 여기서는 뺀다. 링크의 경로는 원래 노트의 폴더에서 센다
  const link = opts.href
  const html = renderObsidian(blockMarkdown(b).replace(/\\label\{[^{}]*\}/g, ''), { ...opts, block: undefined, ...(link && { href: (to: string) => link(to, b.doc) }) })
  return html.trim().replace(' data-n="0"', () => ` ${at}`).replace('</header>', () => `<span class="nb-from" role="link" tabindex="0" title="${esc(b.note)}">${esc(b.note)}</span></header>`)
}
/** 인용 번호를 셀 글: 끼워 넣은 블록의 인용도 그 자리에서 센다 */
export const withEmbeds = (text: string, block: RenderOptions['block']) => (block ? expandBlockEmbeds(text, (ref) => block(ref) ?? null, () => '') : text)

type Token = ReturnType<typeof md.parse>[number]
const missing = (name: string) => `<span class="md-fig-missing">${esc(name)}</span>`
const decoded = (url: string) => { try { return decodeURIComponent(url) } catch { return url } }

/**
 * ![설명](경로)를 그린다. markdown-it의 alt는 설명 속 자리표시를 그대로 두어, 되돌린 수식의 HTML이 속성을 깨뜨렸다 (12/15 피드백 21:41).
 * plain: 자리표시를 태그 없는 글로. image를 주면 주소를 그것으로 바꾸고, 그림만 있는 문단은 노트의 그림(figure.md-fig)처럼 설명을 아래에 단다.
 */
function drawImages(tokens: Token[], { image, picture, caption: under }: Pick<RenderOptions, 'image' | 'picture' | 'caption'>, plain: (s: string) => string): void {
  const draw = (img: Token) => {
    const src = String(img.attrGet('src') ?? ''), title = img.attrGet('title')
    const caption = md.renderInline(img.content.replace(/\s*\\label\{[^{}]*\}/g, ''))
    const url = (image || under) && /\.pdf$/i.test(src) ? undefined : image ? image(src) : picture?.(decoded(src)) ?? src
    // renderInline이 이미 &lt; · &quot;로 바꾼 글이라 태그만 떼고, 자리표시의 글만 따로 바꾼다
    const alt = caption.replace(/<[^>]*>/g, '').replace(/\u0001\d+\u0001/g, (m) => esc(plain(m)))
    return { caption, html: url === undefined ? missing(decoded(src)) : `<img src="${esc(url)}" alt="${alt}"${title ? ` title="${esc(plain(title))}"` : ''}>` }
  }
  for (let i = 0; i < tokens.length; i++) {
    const kids = tokens[i]!.children
    if (tokens[i]!.type !== 'inline' || !kids) continue
    const only = kids.length === 1 && kids[0]!.type === 'image' && tokens[i - 1]?.type === 'paragraph_open' ? kids[0]! : null
    if ((image || under) && only) {
      const { html, caption } = draw(only)
      const content = `<figure class="md-fig">${html}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>\n`
      tokens.splice(i - 1, 3, Object.assign(tokens[i - 1]!, { type: 'html_block', tag: '', nesting: 0, content }))
      i--
      continue
    }
    for (const kid of kids) if (kid.type === 'image') Object.assign(kid, { content: draw(kid).html, type: 'html_inline', tag: '', children: null })
  }
}

/** 코드 글씨를 링크로 (RenderOptions.code). 이미 링크인 글 속은 그대로 둔다 */
function drawCode(tokens: Token[], code: RenderOptions['code']): void {
  if (!code) return
  for (const { type, children } of tokens) {
    if (type !== 'inline' || !children) continue
    let links = 0
    for (const kid of children) {
      if (kid.type === 'link_open') links++
      else if (kid.type === 'link_close') links--
      const html = kid.type === 'code_inline' && !links ? code(kid.content.trim()) : undefined
      if (html) Object.assign(kid, { type: 'html_inline', tag: '', content: html })
    }
  }
}

/** 출처 링크 (명세 109): 노트에 적힌 상대 경로는 화면의 주소가 아니라서 그 작업의 그 주장으로 가는 주소로 바꾸고, 주장의 지금 상태가 다르면 주의 태그를 붙인다 */
function drawClaims(tokens: Token[], { claimHref, claimCaution }: Pick<RenderOptions, 'claimHref' | 'claimCaution'>): void {
  for (const { type, children } of tokens) {
    if (type !== 'inline' || !children) continue
    let ref: ClaimRef | undefined
    for (const kid of children) {
      const html = (content: string) => Object.assign(kid, { type: 'html_inline', tag: '', content })
      if (kid.type === 'link_open') {
        ref = claimRefOf(String(kid.attrGet('href') ?? ''))
        if (ref) html(claimHref ? `<a class="claim-link" href="${esc(claimHref(ref))}">` : '<span class="claim-link">')
      } else if (kid.type === 'link_close' && ref) {
        const caution = claimCaution?.(ref)
        html(`${claimHref ? '</a>' : '</span>'}${caution ? ` <span class="tag caution">${esc(caution)}</span>` : ''}`)
        ref = undefined
      }
    }
  }
}

function drawLinks(tokens: Token[], href: RenderOptions['href']): void {
  if (href) for (const { children } of tokens) {
    let closed = false
    for (const kid of children ?? []) {
      const html = (content: string) => Object.assign(kid, { type: 'html_inline', tag: '', content })
      if (kid.type === 'link_open') {
        // 주소 하나만 넘긴다: 둘째 자리(doc)는 끼워 넣은 블록만 쓴다
        const to = href(String(kid.attrGet('href') ?? ''))
        closed = to === null
        if (to === null) html(`<span title="${esc(t('저장소 밖의 경로라 열지 않습니다', 'Not opened: this path is outside the repository'))}">`)
        else if (to !== undefined) kid.attrSet('href', to)
      } else if (kid.type === 'link_close' && closed) { html('</span>'); closed = false }
    }
  }
}

function drawItems(tokens: Token[], item: RenderOptions['item']): void {
  if (!item) return
  for (let i = 0; i < tokens.length; i++) {
    const inline = tokens[i + 2]
    if (tokens[i]!.type !== 'list_item_open' || inline?.type !== 'inline') continue
    const got = item(inline.content), kids = inline.children ?? [], first = kids[0]
    if (!got) continue
    const Tok = inline.constructor as new (type: string, tag: string, nesting: number) => Token
    const html = (content = '') => (content ? [Object.assign(new Tok('html_inline', '', 0), { content })] : [])
    if (got.cut && first?.type === 'text') first.content = first.content.slice(got.cut)
    inline.children = [...html(got.before), ...kids, ...html(got.after)]
  }
}

/** 맨 바깥 인용문 가운데 블록을 띠와 글로 바꾼다. data-n은 글에서 몇째 블록인지 (parseNoteBlocks의 차례와 같다) */
function drawBlocks(tokens: Token[]): void {
  let n = 0
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!, inline = tokens[i + 2]
    if (open.type !== 'blockquote_open' || open.level !== 0 || inline?.type !== 'inline') continue
    const [first, ...rest] = inline.content.split('\n')
    const head = blockHead(first!)
    if (!head) continue
    const end = tokens.findIndex((x, k) => k > i && x.type === 'blockquote_close' && x.level === 0)
    const kids = inline.children ?? []
    const cut = kids.findIndex((x) => x.type === 'softbreak' || x.type === 'hardbreak')
    const title = head.title ? ` <span class="nb-title">(${md.renderInline(head.title)})</span>` : ''
    const html = (t: Token, content: string) => Object.assign(t, { type: 'html_block', tag: '', nesting: 0, content })
    html(open, `<section class="nb" data-kind="${head.kind}"${head.color ? ` data-color="${head.color}"` : ''} data-n="${n++}"><header class="nb-head"><span class="nb-name"><b class="nb-kind">${blockKindName(head.kind)}</b>${title}</span></header><div class="nb-body">`)
    html(tokens[end]!, '</div></section>\n')
    inline.content = rest.join('\n')
    inline.children = cut < 0 ? [] : kids.slice(cut + 1)
    if (cut < 0) tokens.splice(i + 1, 3)
  }
}
const PROOF_START = /^(?:(\*\*|\*|__|_)(증명|Proof)\.?\1\.?|(증명|Proof)\.)\s*/i
const PROOF_END = /(?:[□∎■]|\\square|\\blacksquare|\\Box)\s*[.)]?\s*$/

/** 증명 문단들을 <details>로 감싼다. 끝 표시(□ ∎)가 없으면 다음 제목 앞까지 */
export function foldProofs(tokens: Token[], expand: (s: string) => string): void {
  const Tok = tokens[0]?.constructor as (new (type: string, tag: string, nesting: number) => Token) | undefined
  if (!Tok) return
  const htmlTok = (content: string) => Object.assign(new Tok('html_block', '', 0), { content })
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    const inline = tokens[i + 1]
    if (t.type !== 'paragraph_open' || t.level !== 0 || inline?.type !== 'inline') continue
    const m = PROOF_START.exec(inline.content)
    if (!m) continue
    const word = m[2] ?? m[3] ?? '증명'
    inline.content = inline.content.slice(m[0].length)
    inline.children = md.parseInline(inline.content, {})[0]?.children ?? []
    // 최상위 블록을 하나씩: □·∎로 끝나는 블록까지, 또는 다음 제목 바로 앞까지
    let end = i
    for (let j = i; j < tokens.length;) {
      if (j !== i && tokens[j]!.type === 'heading_open' && tokens[j]!.level === 0) break
      let k = j
      if (tokens[j]!.nesting === 1) for (let depth = 0; k < tokens.length; k++) { depth += tokens[k]!.nesting; if (depth === 0) break }
      end = k
      const text = tokens.slice(j, k + 1).filter((x) => x.type === 'inline').map((x) => expand(x.content).replace(/<[^>]*>/g, '')).join(' ')
      if (PROOF_END.test(text.trim())) break
      j = k + 1
    }
    tokens.splice(end + 1, 0, htmlTok('</details>\n'))
    tokens.splice(i, 0, htmlTok(`<details class="ob-proof"><summary>${esc(word)}</summary>\n`))
    i = end + 2
  }
}

export function ObsidianMarkdown({ text, options }: { text: string; options?: RenderOptions }) {
  const html = useMemo(() => renderObsidian(text, options), [text, options])
  // 개념노트 본문은 고른 글 메모의 하이라이트를 칠한다 (RecordContext가 있을 때만)
  const ref = useRef<HTMLDivElement>(null)
  const openMark = useRecordPaint(ref, html)
  const zoom = useFigureZoom(ref, html)
  return <>
    <div className="ob-md" ref={ref} onClick={(event) => { if (!openMark(event)) zoom.onClick(event.target) }} onKeyDown={(event) => { openMark(event) }} dangerouslySetInnerHTML={{ __html: html }} />
    {zoom.gallery}
  </>
}
