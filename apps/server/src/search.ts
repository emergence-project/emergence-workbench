// 전역 검색의 목록: 모든 프로젝트의 카드·노트·장·진술 이름, 라이브러리 문헌노트, 네트워킹의 사람 (10/4 19:33 피드백)
import fs from 'node:fs'
import path from 'node:path'
import { personId } from '@rw/core'
import type { LibraryPaperHit, LibraryPaperSearch, SearchItem } from '@rw/core/contract/search'
import { t } from './i18n.js'
import { listLibraryNotes, type LibraryNote } from './libraryNotes.js'
import { allManuscripts } from './manuscript.js'
import type { BibEntry } from './materials.js'
import { detex, lastNames, LIBRARY_BIB, libraryBibEntries } from './papers.js'
import { fold } from './recordSearch.js'
import type { Registry } from './registry.js'
import { listStatements } from './statements.js'
import { readTopics } from './topics.js'
import { WorkbenchError } from './workbench.js'

export type { SearchItem } from '@rw/core/contract/search'

const noteItem = (n: LibraryNote): SearchItem => ({ kind: n.kind === 'paper' ? 'paper' : 'concept', id: n.id, title: n.title || n.id, also: [n.id, n.authors, n.year, n.eprint].filter(Boolean).join(' ') })

/** 검색 창을 열 때 한 번 받는 목록. 프로젝트 하나를 읽지 못해도 나머지는 낸다 */
export function searchCatalog(registry: Registry, notes: LibraryNote[] = listLibraryNotes(registry.libraryPath, undefined, registry.researchPaths())): SearchItem[] {
  const out: SearchItem[] = []
  for (const r of registry.list()) {
    out.push({ kind: 'project', id: r.id, title: r.title, also: r.tags.map((t) => `#${t}`).join(' '), rid: r.id })
    if (!r.available) continue
    const at = { rid: r.id, project: r.title }
    try {
      const wb = registry.get(r.id)
      const topics = readTopics(wb)
      for (const t of topics) out.push({ kind: 'card', id: t.id, title: t.title, ...at })
      const topicOf = (file: string) => { const id = /^workbench\/topics\/([^/]+)\//.exec(file)?.[1]; return id ? topics.find((t) => t.id === id)?.title : undefined }
      const seen = new Set<string>()
      for (const m of allManuscripts(wb)) {
        const first = m.parts[0]?.file ?? m.main
        const topic = topicOf(m.main)
        out.push({ kind: 'note', id: m.key || m.main, title: m.name, also: m.main, file: first, noteKind: m.kind, ...at, ...(topic ? { within: topic } : {}) })
        seen.add(first)
        for (const p of m.parts) {
          if (p.line || seen.has(p.file)) continue // 한 파일 원고의 절은 그 파일 하나로
          seen.add(p.file)
          out.push({ kind: 'part', id: p.id, title: p.title, also: `${p.file} ${m.name}`, file: p.file, ...at, within: m.name })
        }
      }
      for (const s of listStatements(wb.root)) {
        const label = (s.label ?? '').split(',')[0]!.trim()
        out.push({ kind: 'statement', id: s.id, title: [label, s.title].filter(Boolean).join(' ') || s.id, also: s.id, ...at })
      }
    } catch { /* 읽지 못한 프로젝트는 이름만 */ }
  }
  for (const n of notes) {
    if (n.format === 'md' && n.kind === 'concept') continue // Markdown 개념노트는 개념노트 색인에서 찾는다. 문헌노트는 Markdown도 여기서
    out.push(noteItem(n))
  }
  const people = new Map<string, SearchItem>()
  for (const a of registry.authors) people.set(personId(a.name), { kind: 'person', id: personId(a.name), title: a.name, also: a.affiliations.join(' ') })
  for (const p of registry.people) {
    const id = personId(p.name)
    const prev = people.get(id)
    people.set(id, { kind: 'person', id, title: p.name, also: [prev?.also, ...(p.aliases ?? []), ...(p.tags ?? []), p.note].filter(Boolean).join(' ') })
  }
  out.push(...people.values())
  return out
}

/** references.bib의 논문들을 목록의 꼴로. bib가 바뀔 때만 다시 만든다(libraryBibEntries의 캐시 값마다 한 번): 만든 줄은 고치지 않는다 */
interface BibItem { item: SearchItem; entry: BibEntry }
const bibItems = new WeakMap<BibEntry[], Map<string, BibItem>>()
function bibItemsOf(lib: string): Map<string, BibItem> {
  const entries = libraryBibEntries(lib)
  let map = bibItems.get(entries)
  if (!map) {
    map = new Map(entries.map((e) => [e.key, {
      item: { kind: 'paper', id: e.key, title: detex(e.title ?? e.key), also: [detex(e.author ?? e.editor ?? ''), e.year, e.eprint, e.doi].filter(Boolean).join(' ') }, entry: e,
    }]))
    bibItems.set(entries, map)
  }
  return map
}

/**
 * 목록에 references.bib의 논문을 더한다 (MCP search_library, 12/26 피드백). 검색 창은 이 목록을 받지 않고 아래 searchPapers로 찾는다.
 * 문헌노트가 있는 논문은 한 줄로 합친다. 논문 목록을 읽지 못하면 오류를 낸다: 빈 목록은 「논문이 없다」로 읽힌다
 */
export function withLibraryPapers(items: SearchItem[], lib: string | undefined): SearchItem[] {
  if (!lib) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았습니다', 'No shared library is set'))
  // 가리키는 곳이 없는 링크는 없는 파일처럼 보여 빈 목록이 된다
  const bib = path.join(lib, LIBRARY_BIB)
  if (!fs.existsSync(bib) && fs.lstatSync(bib, { throwIfNoEntry: false })) throw new WorkbenchError(500, t('references.bib가 가리키는 파일이 없어 논문 목록을 읽지 못했습니다', 'Could not read the paper list: references.bib links to a file that does not exist'))
  const papers = new Map<string, SearchItem>()
  for (const [key, b] of bibItemsOf(lib)) papers.set(key, b.item)
  const rest = items.filter((x) => {
    const p = x.kind === 'paper' && papers.get(x.id)
    if (!p) return true
    if (x.title !== p.title && x.title !== x.id) papers.set(x.id, { ...p, also: [p.also, x.title].filter(Boolean).join(' ') })
    return false
  })
  return [...rest, ...papers.values()]
}

/** 접은 글(fold)은 줄마다 한 번 만든다. bib의 줄은 bib가 바뀔 때까지 같은 것이라 다시 만들지 않는다 */
const folded = new WeakMap<SearchItem, { title: string; id: string; all: string }>()
function foldedOf(x: SearchItem) {
  let f = folded.get(x)
  if (!f) { f = { title: fold(x.title), id: fold(x.id), all: fold(`${x.title} ${x.id} ${x.also ?? ''}`) }; folded.set(x, f) }
  return f
}

/** 붙여 넣은 arXiv · DOI 주소와 앞말(arXiv: · doi:)을 bib에 적힌 꼴인 번호만으로. arXiv 번호의 판(v2)과 .pdf도 뗀다 */
const bareIds = (q: string): string => q
  .replace(/(?:https?:\/\/)?(?:www\.)?arxiv\.org\/(?:abs|pdf|html)\//gi, '')
  .replace(/(?:https?:\/\/)?(?:dx\.)?doi\.org\/|\bdoi:\s*/gi, '')
  .replace(/\barxiv[:\s]\s*(?=\d{4}\.\d|[a-z-]+(?:\.[a-z]{2})?\/\d{7})/gi, '')
  .replace(/(?<=^|\s)(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?(?=\s|$)/gi, '$1')

/**
 * 검색 창의 논문 찾기: bib 키 · 제목 · 저자 · 연도 · arXiv · DOI에 찾는 말의 낱말이 모두 든 논문. 합치는 것은 withLibraryPapers가 한다.
 * 순서: 키가 같거나 제목이 찾는 말로 시작하면 앞, 제목에 낱말이 모두 있으면 그다음 (화면 searchMatch.ts와 같은 규칙).
 * bib를 읽지 못하면 까닭(error)과 함께 문헌노트에서만 찾는다. 라이브러리가 없으면 빈 답이다
 */
export function searchPapers(notes: LibraryNote[], lib: string | undefined, q: string, limit: number): LibraryPaperSearch {
  const whole = fold(bareIds(q)).trim()
  const words = whole.split(/\s+/).filter(Boolean)
  if (!lib|| !words.length) return { items: [], total: 0 }
  const own = new Map(notes.filter((n) => n.kind === 'paper').map((n) => [n.id, n]))
  let items = [...own.values()].map(noteItem)
  let bib = new Map<string, BibItem>()
  let error: string | undefined
  try {
    items = withLibraryPapers(items, lib)
    bib = bibItemsOf(lib)
  } catch (e) {
    // 파일 시스템의 오류 글에는 이 컴퓨터의 경로가 들어 있어 부호만 보인다
    const code = (e as NodeJS.ErrnoException).code
    error = e instanceof WorkbenchError ? e.message : t(`references.bib를 읽지 못했습니다${code ? ` (${code})` : ''}`, `Could not read references.bib${code ? ` (${code})` : ''}`)
  }
  const found: { x: SearchItem; score: number }[] = []
  for (const x of items) {
    const f = foldedOf(x)
    if (!words.every((w) => f.all.includes(w))) continue
    found.push({ x, score: f.id === whole || f.title.startsWith(whole) ? 0 : words.every((w) => f.title.includes(w)) ? 1 : 2 })
  }
  found.sort((a, b) => a.score - b.score) // 같은 점수는 목록의 차례 그대로
  return {
    items: found.slice(0, limit).map(({ x }): LibraryPaperHit => {
      const e = bib.get(x.id)?.entry, n = own.get(x.id)
      const { year, eprint } = e ?? n ?? {}
      return { id: x.id, title: x.title, authors: lastNames(e ? e.author ?? e.editor : n?.authors), ...(year && { year }), ...(eprint && { eprint }), ...(!e && { noteOnly: true as const }) }
    }),
    total: found.length,
    ...(error && { error }),
  }
}
