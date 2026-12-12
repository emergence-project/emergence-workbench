// 정리하지 않은 인용 (명세 87 PR 4): 프로젝트 노트 · 원고가 인용한 논문 가운데 라이브러리에 정리가 없는 것
import fs from 'node:fs'
import path from 'node:path'
import type { BibEntry } from '@rw/core/contract/research'
import type { UnsummarizedCite } from '@rw/core/contract/papers'
import { citedKeys } from './libraryBib.js'
import { inlineCites, listConceptMd } from './conceptNotes.js'
import { sameWork } from './conceptUsage.js'
import { allManuscripts } from './manuscript.js'
import { listMaterials } from './materials.js'
import { libraryBibEntries } from './papers.js'
import type { ConceptIndex } from './conceptIndex.js'
import type { Workbench } from './workbench.js'

/** 노트 파일마다 인용한 키: .tex는 \cite류, .md는 [@키]. 키 → 인용한 파일들 (나온 순서) */
export function projectCites(wb: Workbench): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const files = [...new Set(allManuscripts(wb).flatMap((m) => [m.main, ...m.parts.map((p) => p.file)]))]
  for (const file of files) {
    let text: string
    try { text = fs.readFileSync(path.join(wb.repo, file), 'utf8') } catch { continue }
    const keys = file.endsWith('.md') ? inlineCites(text) : citedKeys(text)
    for (const k of keys) {
      const at = out.get(k)
      if (!at) out.set(k, [file])
      else if (!at.includes(file)) at.push(file)
    }
  }
  return out
}

/** 라이브러리에 문헌노트(papers/<키>.md · .tex)가 있는 키 */
export function paperNoteKeys(lib: string | undefined): string[] {
  const dir = lib && path.join(lib, 'papers')
  if (!dir || !fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => !f.startsWith('.') && (f.endsWith('.md') || f.endsWith('.tex'))).map((f) => f.replace(/\.(md|tex)$/, ''))
}

/** 개념노트가 출처로 든 키 (머리말 sources:와 본문 [@키]). 색인이 있으면 색인에서 읽는다 */
export function conceptCiteKeys(lib: string | undefined, index: ConceptIndex | null): string[] {
  if (index) {
    index.refresh()
    return (index.db.prepare('SELECT DISTINCT key FROM cites').all() as { key: string }[]).map((r) => r.key)
  }
  return [...new Set(listConceptMd(lib).flatMap((n) => [...n.meta.sources, ...inlineCites(n.body)]))]
}

/**
 * 정리했다 = 문헌노트가 있거나, 어느 개념노트의 sources가 그 논문을 든다.
 * 키가 달라도 같은 논문(arXiv · DOI · 긴 제목이 같음)이면 정리한 것으로 본다.
 * 프로젝트 노트가 이은 개념노트가 다룬 경우는 둘째 조건에 든다.
 */
export function unsummarizedCites(wb: Workbench, lib: string | undefined, conceptKeys: string[]): UnsummarizedCite[] {
  const cites = projectCites(wb)
  if (cites.size === 0) return []
  const bib = [...listMaterials(wb.root, wb.readResearch().sources).bib, ...libraryBibEntries(lib)]
  const entry = (k: string): BibEntry | undefined => bib.find((e) => e.key === k)
  const done = new Set([...paperNoteKeys(lib), ...conceptKeys])
  const doneEntries = [...done].map(entry).filter((e): e is BibEntry => !!e)
  const out: UnsummarizedCite[] = []
  for (const [key, files] of cites) {
    if (done.has(key)) continue
    const e = entry(key)
    if (e && doneEntries.some((d) => sameWork(e, d))) continue
    out.push({ key, ...(e?.title && { title: e.title }), files })
  }
  return out
}
