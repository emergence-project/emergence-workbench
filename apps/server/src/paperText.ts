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
/** 글을 뽑지 못한 쪽의 자리: 그 앞뒤 쪽의 글을 이어진 것으로 읽지 않게 */
const NO_TEXT = '\uFFFF'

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
/** 붙은 글자를 풀고, 줄 가운데의 보이지 않는 하이픈을 떼고, 한글 · 악센트의 적는 꼴을 맞춘다. NFKC는 쓰지 않는다: 10²을 102와 같게 만든다 */
const plain = (s: string) => s.normalize('NFC').replace(/\u00AD(?![ \t]*\r?\n)/g, '').replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c]!)

// 구절을 견주는 규칙. 같게 보는 것은 줄바꿈과 빈칸 · 줄 끝에서 나뉜 낱말 · 붙은 글자뿐이다. 대소문자 · 부호 · 숫자가 다르면 찾지 못한다.
// 한 글자씩 견준다: 구절 전체를 정규식 하나로 만들면 긴 한국어 구절에서 「Stack overflow」로 멈춘다
const LINE_END = /[ \t]*\r?\n\s*/y
const SPACES = /\s+/y
/** 줄 끝에서 하이픈으로 나뉜 낱말의 자리. 앞뒤가 두 글자 이상일 때만이다: 식의 「x-↵y」를 「xy」로 읽지 않게 */
const SPLIT = /(?<=\p{L}\p{L})[-‐\u00AD][ \t]*\r?\n\s*(?=\p{Ll}{2})/uy
const HYPHEN = /[-‐\u00AD]\s*/y
/** 구절의 조각: 나뉜 낱말의 하이픈(PDF의 글에서 옮기면 「exam-↵ple」이 그대로 들어온다) · 빈칸 · 한 글자 */
const TOKEN = /(?<=\p{L}\p{L})[-‐\u00AD]\s+(?=\p{Ll}{2})|\s+|[^]/gu
const HANGUL = /\p{Script=Hangul}/u
/**
 * 구절의 양 끝이 낱말이나 수의 가운데이면 맞다고 하지 않는다: 「un-↵stable」의 stable, 「can’t」의 can, 「− 0.53」의 0.53, 「1/2」의 1.
 * 진짜 뺄셈 앞에서 잘린 구절도 함께 걸리지만, 에이전트가 낱말째로 더 길게 옮기면 찾는다. 한글 낱말 뒤에는 조사가 붙으므로 그 끝은 보지 않는다
 */
const CUT_START = { letter: /(?:[\p{L}\p{M}−]|[\p{L}\p{N}](?:['’]|[-‐‑–\u00AD](?:[ \t]*\r?\n\s*)?))$/u, number: /(?:\p{N}[.,:]?|(?!\p{Script=Hangul})\p{L}|[-‐‑–−/]\s*)$/u }
const CUT_END = { letter: /^(?:\p{M}|(?:['’]|[-‐‑–\u00AD](?:[ \t]*\r?\n\s*)?)?(?!\p{Script=Hangul})\p{L})/u, number: /^(?:[.,:]?\p{N}|\s*[-‐‑–−/]\s*\p{N})/u }
const NEAR = 40
const kindOf = (c: string) => (/\p{N}/u.test(c) ? 'number' as const : /\p{L}/u.test(c) ? 'letter' as const : undefined)

function phraseSpans(text: string, phrase: string): { start: number; end: number }[] {
  const toks = [...phrase.matchAll(TOKEN)].map((m) => m[0])
  /** re가 at에서 맞으면 그 끝, 아니면 at */
  const skip = (re: RegExp, at: number) => { re.lastIndex = at; return re.test(text) ? re.lastIndex : at }
  const endFrom = (start: number): number | undefined => {
    let at = start
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i]!, prev = toks[i - 1] ?? ''
      if (/^\s/.test(tok)) { const next = skip(SPACES, at); if (next === at) return undefined; at = next; continue }
      if (/^[-‐\u00AD]\s/.test(tok)) { at = skip(HYPHEN, at); continue }
      if (!text.startsWith(tok, at)) {
        // 한글은 하이픈 없이 낱말 가운데에서 줄이 바뀐다
        at = HANGUL.test(prev) && HANGUL.test(tok) ? skip(LINE_END, at) : skip(SPLIT, at)
        if (!text.startsWith(tok, at)) return undefined
      }
      at += tok.length
      // 「long-↵range」는 「long-range」와 같다
      if (/[-‐–—]/.test(tok) && !/^\s/.test(toks[i + 1] ?? ' ')) at = skip(LINE_END, at)
    }
    return at
  }
  // 「.53」도 수의 가운데다
  const first = kindOf(/^[.,]\p{N}/u.test(phrase) ? toks[1]! : toks[0]!), last = kindOf(toks.at(-1)!), endsHangul = HANGUL.test(toks.at(-1)!)
  const cut = (start: number, end: number) => (first && CUT_START[first].test(text.slice(Math.max(0, start - NEAR), start)))
    || (last && !endsHangul && CUT_END[last].test(text.slice(end, end + NEAR)))
  const spans: { start: number; end: number }[] = []
  for (let at = text.indexOf(toks[0]!); at >= 0;) {
    const end = endFrom(at), ok = end !== undefined && !cut(at, end)
    if (ok) spans.push({ start: at, end })
    at = text.indexOf(toks[0]!, ok ? end : at + 1)
  }
  return spans
}

/** 구절이 있는 자리들. 쪽을 넘는 구절은 두 쪽의 글이 바로 이어질 때만 찾는다(사이에 머리글 · 쪽 번호가 있으면 찾지 못한다) */
export function findInPages(key: string, pages: readonly string[], find: string, from = 1, to = pages.length): PaperText {
  // 낱말에 붙은 하이픈 뒤의 줄바꿈은 나뉜 낱말이 아니면 떼어 본다 (「non-↵Abelian」 · 「X-↵ray」)
  const phrase = plain(find).trim().replace(/(?<=\S)([-‐–—])[ \t]*\r?\n\s*(?!\s)(?!(?<=\p{L}\p{L}[-‐]\s+)\p{Ll}{2})/gu, '$1')
  if (!phrase) throw new WorkbenchError(400, t('찾을 구절이 비어 있습니다', 'The phrase to find is empty'))
  if (phrase.length > FIND_MAX) throw new WorkbenchError(400, t(`찾을 구절은 ${FIND_MAX}자까지입니다`, `The phrase to find can have at most ${FIND_MAX} characters`))
  const [a, b] = range(key, pages, from, to)
  const texts = pages.slice(a - 1, b).map((p) => plain(p).trim())
  const noText = texts.flatMap((p, i) => (p ? [] : [a + i]))
  if (noText.length === texts.length) throw new WorkbenchError(422, t(`${key}의 PDF ${a}-${b}쪽에서 글을 뽑지 못했습니다 (그림으로만 된 쪽일 수 있습니다)`, `No text could be taken from pages ${a}-${b} of the PDF of ${key} (they may be images only)`))
  const starts: number[] = []
  let all = ''
  for (const p of texts) { if (starts.length) all += '\n'; starts.push(all.length); all += p || NO_TEXT }
  const pageAt = (at: number) => a + starts.filter((s) => s <= at).length - 1
  const flat = (s: string) => s.replace(/\s+/g, ' ')
  const found = phraseSpans(all, phrase)
  const hits = found.slice(0, HITS_MAX).map(({ start, end }) => {
    const page = pageAt(start), endPage = pageAt(end - 1)
    return {
      page, ...(endPage > page && { endPage }),
      before: flat(all.slice(Math.max(starts[page - a]!, start - AROUND), start)),
      match: flat(all.slice(start, end)),
      after: flat(all.slice(end, Math.min(starts[endPage - a + 1] ?? all.length, end + AROUND))),
    }
  })
  return { key, pages: pages.length, from: a, to: b, text: '', found: { total: found.length, hits, noText } }
}

export async function paperText(registry: Registry, key: string, from?: number, to?: number, find?: string): Promise<PaperText> {
  const pages = await pdfPages(await readyPaperPdf(registry, key))
  return find === undefined ? pagesText(key, pages, from, to) : findInPages(key, pages, find, from, to)
}
