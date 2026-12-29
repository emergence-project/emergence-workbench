import { codeSpan } from '@rw/core'
import { selectsTextOf, texOf } from './selectedText'

/**
 * 그려진 메모 글(memo.tsx의 MemoText)에서 고른 부분을 원문처럼 마크다운으로 읽는다.
 * 브라우저가 복사하는 글에는 목록 기호 · 번호 · 굵게 · 코드 표시가 없고, 수식은 글자마다 줄이 나뉜다.
 * 감싸는 기호는 고른 글이 그 요소의 밖까지 걸칠 때만 붙인다: 항목 하나나 코드 하나의 안에서 고른 글은 글만 복사된다.
 */

/** 글이 아닌 것: 단추 · 코드 블록의 막대 · 차례 끝의 시간 */
const SKIP = 'button:not([data-md]), input, textarea, select, svg, style, script, [aria-hidden="true"], .memo-pre-bar, .ac-answer-end'
const INLINE = /^(A|ABBR|B|BUTTON|CODE|DEL|EM|I|KBD|LABEL|MARK|S|SMALL|SPAN|STRONG|SUB|SUP|TIME|U)$/
/** 낱말 잇기 기호 (linkMark.tsx) */
const JOINER = /\u2060/g

const elementOf = (n: Node) => (n instanceof Element ? n : n.parentElement)

/** 글이 있는 첫 자리와 끝 자리로 줄인 범위. 세 번 눌러 고르면 끝이 다음 문단의 처음에 닿는다. 글이 없으면 null */
export function trimmedRange(range: Range): Range | null {
  const top = elementOf(range.commonAncestorContainer)
  if (!top) return null
  const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
  let first: [Text, number] | undefined, last: [Text, number] | undefined
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!(n instanceof Text) || !range.intersectsNode(n) || n.parentElement?.closest(SKIP)) continue
    const [from, to] = bounds(range, n), text = n.data.slice(from, to)
    if (!text.trim()) continue
    first ??= [n, from + text.length - text.trimStart().length]
    last = [n, from + text.trimEnd().length]
  }
  if (!first || !last) return null
  const out = document.createRange()
  out.setStart(...first)
  out.setEnd(...last)
  return out
}

const bounds = (range: Range, n: Text): [number, number] => [n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : n.length]

/** 표 · 목록의 안쪽 조각에서 만나면 그 표 · 목록 전체에서부터 읽는다 (칸 하나나 항목 하나의 안이면 그 안에서) */
function rootOf(range: Range): Element | null {
  const at = elementOf(range.commonAncestorContainer)
  if (!at) return null
  if (/^(TR|THEAD|TBODY)$/.test(at.tagName)) return at.closest('table')
  return at
}

/** 범위의 마크다운. 기호를 붙일 것이 없는 자리(코드 · 링크의 안)면 null: 브라우저의 복사에 맡긴다 */
export function rangeMarkdown(picked: Range): string | null {
  const range = trimmedRange(picked), root = range && rootOf(range)
  if (!range || !root || root.closest('pre, code, a')) return null
  const formula = root.closest('.katex')
  if (formula) return texOf(formula)
  const read = reader(range)
  return (/^(UL|OL|TABLE)$/.test(root.tagName) && root.closest('.memo-text') ? read.block(root) : read.blocks(root)).trim() || null
}

function reader(range: Range) {
  const has = (e: Element) => range.intersectsNode(e) && !e.matches(SKIP)

  const inline = (n: Node): string => {
    if (n instanceof Text) return range.intersectsNode(n) ? n.data.slice(...bounds(range, n)).replace(JOINER, '').replace(/\s+/g, ' ') : ''
    if (!(n instanceof Element) || !has(n)) return ''
    if (n.matches('.katex')) return selectsTextOf(range, n) ? texOf(n) ?? '' : ''
    if (n.tagName === 'BR') return '\n'
    // 파일 칩은 파일 이름만 보이므로 적힌 경로 그대로
    const written = n.getAttribute('data-md')
    if (written) return selectsTextOf(range, n) ? written : ''
    const text = [...n.childNodes].map(inline).join('')
    if (!text.trim()) return text
    if (n.tagName === 'CODE') return codeSpan(text)
    if (/^(STRONG|B)$/.test(n.tagName)) return around(text, (s) => `**${s}**`)
    if (n.tagName === 'A') {
      const to = n.getAttribute('href') ?? ''
      return to && to !== text.trim() ? around(text, (s) => `[${s.replace(/[[\]]/g, '')}](${to.replaceAll('(', '%28').replaceAll(')', '%29')})`) : text
    }
    return text
  }

  const list = (e: Element): string => {
    const items = [...e.children].filter((li) => has(li) && selectsTextOf(range, li)).map((li) => ({
      depth: Number(li.getAttribute('data-depth') ?? 0), mark: li.hasAttribute('value') ? `${li.getAttribute('value')}.` : '-', text: blocks(li),
    }))
    const least = Math.min(...items.map((x) => x.depth))
    return items.map((x) => { const pad = '  '.repeat(x.depth - least); return `${pad}${x.mark} ${x.text.replace(/\n+/g, `\n${pad}  `)}` }).join('\n')
  }

  const table = (e: Element): string => {
    const rows = [...e.querySelectorAll('tr')].filter((tr) => has(tr) && selectsTextOf(range, tr))
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`
    return rows.map((tr) => {
      const cells = [...tr.children]
      const text = line(cells.map((c) => (has(c) ? [...c.childNodes].map(inline).join('').trim().replace(/\n/g, ' ').replace(/(?<!\\)\|/g, '\\|') : '')))
      return cells[0]?.tagName === 'TH' ? `${text}\n${line(cells.map((c) => ({ center: ':-:', right: '--:' })[c instanceof HTMLElement ? c.style.textAlign : ''] ?? '---'))}` : text
    }).join('\n')
  }

  const pre = (e: Element): string => {
    const text = [...textsOf(e)].filter((n) => range.intersectsNode(n) && !n.parentElement?.closest(SKIP)).map((n) => n.data.slice(...bounds(range, n))).join('').replace(/\n$/, '')
    const fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((r) => r.length + 1)))
    return `${fence}${e.querySelector('.memo-pre-lang')?.textContent ?? ''}\n${text}\n${fence}`
  }

  const block = (e: Element): string => {
    if (!has(e)) return ''
    if (e.matches('.memo-pre, pre')) return selectsTextOf(range, e) ? pre(e) : ''
    if (e.tagName === 'TABLE') return table(e)
    if (/^(UL|OL)$/.test(e.tagName) && e.closest('.memo-text')) return list(e)
    const text = blocks(e)
    if (!text) return ''
    if (e.tagName === 'BLOCKQUOTE') return text.replace(/^/gm, '> ').replace(/^> $/gm, '>')
    // 화면은 # · ##를 h3으로 그린다 (memo.tsx)
    const level = /^H([3-5])$/.exec(e.tagName)
    return level && e.matches('.memo-h') ? `${'#'.repeat(Number(level[1]) - 1)} ${text}` : text
  }

  /** 안의 글을 문단마다 빈 줄로 나눠. 이어진 글자 · 글 속 요소는 한 문단이다 */
  const blocks = (e: Element): string => {
    const out: string[] = []
    let line = ''
    const end = () => { const s = line.replace(/ *\n */g, '\n').trim(); if (s) out.push(s); line = '' }
    for (const n of e.childNodes) {
      if (n instanceof Element && !INLINE.test(n.tagName) && n.tagName !== 'BR') { end(); const s = block(n); if (s) out.push(s) } else line += inline(n)
    }
    end()
    return out.join('\n\n')
  }
  return { block, blocks }
}

function* textsOf(e: Element): Generator<Text> {
  const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n instanceof Text) yield n
}

/** 기호는 글에 붙이고 앞뒤 빈칸은 밖에 둔다 */
const around = (text: string, wrap: (s: string) => string) => text.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, a: string, s: string, b: string) => a + wrap(s) + b)

/** 서식을 받는 앱(워드 · 문서)에 붙일 HTML: 단추를 빼고, 수식은 원문으로 */
export function rangeHtml(picked: Range): string {
  const range = trimmedRange(picked) ?? picked, root = rootOf(range)
  const box = document.createElement('div')
  box.append(range.cloneContents())
  for (const e of box.querySelectorAll(SKIP)) e.remove()
  // 파일 칩은 앱 밖에서 눌리지 않는다: 코드로 적힌 경로는 코드로, 이름을 단 링크는 이름으로
  for (const e of box.querySelectorAll('[data-md]')) {
    const path = /^`+ ?(.+?) ?`+$/.exec(e.getAttribute('data-md') ?? '')?.[1]
    e.replaceWith(path ? Object.assign(document.createElement('code'), { textContent: path }) : e.textContent ?? '')
  }
  for (const e of box.querySelectorAll('.katex')) e.replaceWith(texOf(e) ?? e.textContent ?? '')
  for (const a of box.querySelectorAll('a')) a.setAttribute('href', a.href)
  // 앱의 CSS 값(var)은 다른 앱에서 읽히지 않는다: 목록의 깊이만 다시 적는다
  for (const li of box.querySelectorAll<HTMLElement>('li[data-depth]')) li.style.marginLeft = `${Number(li.dataset.depth) * 1.5}em`
  if (!root || !/^(UL|OL|TABLE)$/.test(root.tagName)) return box.innerHTML
  const outer = root.cloneNode(false)
  if (!(outer instanceof Element)) return box.innerHTML
  outer.append(...box.childNodes)
  return outer.outerHTML
}
