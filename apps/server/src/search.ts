// 전역 검색의 목록: 모든 프로젝트의 카드·노트·장·진술 이름, 라이브러리 문헌노트, 네트워킹의 사람 (10/4 19:33 피드백)
import fs from 'node:fs'
import path from 'node:path'
import { personId } from '@rw/core'
import type { SearchItem } from '@rw/core/contract/search'
import { t } from './i18n.js'
import { listLibraryNotes, type LibraryNote } from './libraryNotes.js'
import { allManuscripts } from './manuscript.js'
import { detex, LIBRARY_BIB, libraryBibEntries } from './papers.js'
import type { Registry } from './registry.js'
import { listStatements } from './statements.js'
import { readTopics } from './topics.js'
import { WorkbenchError } from './workbench.js'

export type { SearchItem } from '@rw/core/contract/search'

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
    out.push({ kind: n.kind === 'paper' ? 'paper' : 'concept', id: n.id, title: n.title || n.id, also: [n.id, n.authors, n.year, n.eprint].filter(Boolean).join(' ') })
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

/**
 * 목록에 references.bib의 논문을 더한다 (MCP search_library, 12/26 피드백). 화면의 전역 검색은 논문 라이브러리를 찾지 않아 부르지 않는다.
 * 문헌노트가 있는 논문은 한 줄로 합친다. 논문 목록을 읽지 못하면 오류를 낸다: 빈 목록은 「논문이 없다」로 읽힌다
 */
export function withLibraryPapers(items: SearchItem[], lib: string | undefined): SearchItem[] {
  if (!lib) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았습니다', 'No shared library is set'))
  // 가리키는 곳이 없는 링크는 없는 파일처럼 보여 빈 목록이 된다
  const bib = path.join(lib, LIBRARY_BIB)
  if (!fs.existsSync(bib) && fs.lstatSync(bib, { throwIfNoEntry: false })) throw new WorkbenchError(500, t('references.bib가 가리키는 파일이 없어 논문 목록을 읽지 못했습니다', 'Could not read the paper list: references.bib links to a file that does not exist'))
  const papers = new Map<string, SearchItem>()
  for (const e of libraryBibEntries(lib)) {
    papers.set(e.key, { kind: 'paper', id: e.key, title: detex(e.title ?? e.key), also: [detex(e.author ?? e.editor ?? ''), e.year, e.eprint, e.doi].filter(Boolean).join(' ') })
  }
  const rest = items.filter((x) => {
    const p = x.kind === 'paper' && papers.get(x.id)
    if (!p) return true
    if (x.title !== p.title && x.title !== x.id) p.also = [p.also, x.title].filter(Boolean).join(' ')
    return false
  })
  return [...rest, ...papers.values()]
}
