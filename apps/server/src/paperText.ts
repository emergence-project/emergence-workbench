// 논문 PDF 본문 읽기 (명세 87 PR 2, 87-1): bib 키로 PDF(papers.ts readyPaperPdf)의 글을 쪽 머리와 함께 돌려준다. 읽기만 한다.
// 한 번에 6만 자까지: 넘으면 그 앞 쪽에서 끊고 next로 이어 읽을 쪽을 알린다. 한 쪽이 6만 자를 넘으면 그 쪽을 자른다.
// find를 주면 글 대신 그 구절이 있는 쪽과 앞뒤 글을 돌려준다 (명세 144 PR 1): 옮긴 구절이 정말 원문에 있는지 볼 때 쓴다
import type { PaperText } from '@rw/core/contract/papers'
import { t } from './i18n.js'
import { pdfPages } from './pdfText.js'
import { readyPaperPdf } from './papers.js'
import type { Registry } from './registry.js'
import { WorkbenchError } from './workbench.js'

export const PAPER_TEXT_MAX = 60_000
/** 찾을 구절의 길이 한도 · 돌려줄 자리의 수 · 앞뒤로 보일 글자 수 */
export const FIND_MAX = 1000
const HITS_MAX = 5
const AROUND = 200

function range(key: string, pages: readonly string[], from: number, to: number): [number, number] {
  if (!pages.some((p) => p.trim())) throw new WorkbenchError(422, t(`${key}의 PDF에서 글을 뽑지 못했습니다 (그림으로만 된 PDF일 수 있습니다)`, `No text could be taken from the PDF of ${key} (it may be scanned images only)`))
  const a = Math.max(1, Math.min(from, pages.length))
  return [a, Math.max(a, Math.min(to, pages.length))]
}

export function pagesText(key: string, pages: readonly string[], from = 1, to = pages.length, max = PAPER_TEXT_MAX): PaperText {
  const [a, b] = range(key, pages, from, to)
  let text = '', last = a - 1
  for (let n = a; n <= b; n++) {
    const part = `${n > a ? '\n\n' : ''}[page ${n}]\n${pages[n - 1]!.trim()}`
    if (text.length + part.length > max) {
      // 첫 쪽부터 넘치면 그 쪽만 잘라 준다 (다음은 그 다음 쪽)
      if (n === a) { text = `${part.slice(0, max)}\n… (page ${n} cut)`; last = n }
      break
    }
    text += part; last = n
  }
  return { key, pages: pages.length, from: a, to: last, text, ...(last < b && { next: last + 1 }) }
}

const LIGATURES: Record<string, string> = { ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl', ﬅ: 'st', ﬆ: 'st' }
/** 붙은 글자를 풀고 한글 · 악센트의 적는 꼴을 맞춘다. NFKC는 쓰지 않는다: 10²을 102와 같게 만든다 */
const plain = (s: string) => s.normalize('NFC').replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c]!)

const LINE_END = String.raw`[ \t]*\r?\n\s*`
/** 줄 끝에서 하이픈으로 나뉜 낱말의 자리. 앞뒤가 두 글자 이상일 때만이다: 식의 「x-↵y」를 「xy」로 읽지 않게 */
const SPLIT = String.raw`(?:(?<=\p{L}\p{L})[-‐\u00AD]${LINE_END}(?=\p{Ll}{2}))?`

/**
 * 구절을 찾는 식. 같게 보는 것은 줄바꿈과 빈칸 · 줄 끝에서 나뉜 낱말 · 붙은 글자뿐이다.
 * 대소문자 · 부호 · 숫자가 다르면 찾지 못한다. 낱말이나 수의 일부(0.53의 0.5)도 맞다고 하지 않는다
 */
function phrasePattern(phrase: string): RegExp {
  let src = '', prev = ''
  // 구절도 PDF의 글에서 옮기므로 나뉜 낱말(「exam-↵ple」)이 그대로 들어 있을 수 있다
  for (const [tok] of phrase.matchAll(/(?<=\p{L}\p{L})[-‐\u00AD]\s+(?=\p{Ll}{2})|\s+|[^]/gu)) {
    if (/^[-‐\u00AD]\s/.test(tok)) { src += String.raw`(?:[-‐\u00AD]\s*)?`; prev = ''; continue }
    if (/^\s/.test(tok)) { src += String.raw`\s+`; prev = ''; continue }
    if (/\p{L}/u.test(prev) && /\p{Ll}/u.test(tok)) src += SPLIT
    // 한글은 하이픈 없이 낱말 가운데에서 줄이 바뀐다
    else if (/\p{Script=Hangul}/u.test(prev) && /\p{Script=Hangul}/u.test(tok)) src += `(?:${LINE_END})?`
    src += tok.replace(/[\\^$.*+?()[\]{}|/]/, String.raw`\$&`)
    if (/[-‐–—]/.test(tok)) src += `(?:${LINE_END})?`
    prev = tok
  }
  const first = /^\p{N}/u.test(phrase) ? String.raw`(?<!\p{N}|\p{N}[.,])` : /^\p{L}/u.test(phrase) ? String.raw`(?<!\p{L})` : ''
  // 한글 낱말 뒤에는 조사가 붙는다: 끝은 한글이 아닌 글자만 본다
  const last = /\p{N}$/u.test(phrase) ? String.raw`(?!\p{N}|[.,]\p{N})` : /\p{L}$/u.test(phrase) && !/\p{Script=Hangul}$/u.test(phrase) ? String.raw`(?!(?!\p{Script=Hangul})\p{L})` : ''
  return new RegExp(first + src + last, 'gu')
}

/** 구절이 있는 자리들. 쪽을 넘는 구절은 두 쪽의 글이 바로 이어질 때만 찾는다(사이에 머리글 · 쪽 번호가 있으면 찾지 못한다) */
export function findInPages(key: string, pages: readonly string[], find: string, from = 1, to = pages.length): PaperText {
  const phrase = plain(find).trim()
  if (!phrase) throw new WorkbenchError(400, t('찾을 구절이 비어 있습니다', 'The phrase to find is empty'))
  if (phrase.length > FIND_MAX) throw new WorkbenchError(400, t(`찾을 구절은 ${FIND_MAX}자까지입니다`, `The phrase to find can have at most ${FIND_MAX} characters`))
  const [a, b] = range(key, pages, from, to)
  const texts = pages.slice(a - 1, b).map((p) => plain(p).trim())
  const noText = texts.flatMap((p, i) => (p ? [] : [a + i]))
  if (noText.length === texts.length) throw new WorkbenchError(422, t(`${key}의 PDF ${a}-${b}쪽에서 글을 뽑지 못했습니다 (그림으로만 된 쪽일 수 있습니다)`, `No text could be taken from pages ${a}-${b} of the PDF of ${key} (they may be images only)`))
  const starts: number[] = []
  let all = ''
  for (const p of texts) { if (starts.length) all += '\n'; starts.push(all.length); all += p }
  const pageAt = (at: number) => a + starts.filter((s) => s <= at).length - 1
  const flat = (s: string) => s.replace(/\s+/g, ' ')
  const found = [...all.matchAll(phrasePattern(phrase))]
  const hits = found.slice(0, HITS_MAX).map((m) => {
    const end = m.index + m[0].length, page = pageAt(m.index), endPage = pageAt(end - 1)
    return {
      page, ...(endPage > page && { endPage }),
      before: flat(all.slice(Math.max(starts[page - a]!, m.index - AROUND), m.index)),
      match: flat(m[0]),
      after: flat(all.slice(end, Math.min(starts[endPage - a + 1] ?? all.length, end + AROUND))),
    }
  })
  return { key, pages: pages.length, from: a, to: b, text: '', found: { total: found.length, hits, noText } }
}

export async function paperText(registry: Registry, key: string, from?: number, to?: number, find?: string): Promise<PaperText> {
  const pages = await pdfPages(await readyPaperPdf(registry, key))
  return find === undefined ? pagesText(key, pages, from, to) : findInPages(key, pages, find, from, to)
}
