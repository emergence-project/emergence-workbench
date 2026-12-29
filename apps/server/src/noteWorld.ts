import fs from 'node:fs'
import { appLinkTarget, conceptBaseName, conceptLinkTarget, LIBRARY_RID, linkName, nameMap, nameOf, pathLinkTarget, sameNoteFile, topicKey, type NoteLinkTarget } from '@rw/core'
import type { ConceptIndex } from './conceptIndex.js'
import { scanConceptFiles } from './conceptFiles.js'
import { linkTargetOf, resolveLink } from './conceptLinks.js'
import { metaOf, splitFrontmatter } from './conceptNotes.js'
import { noteBodies } from './noteList.js'
import { fileCache } from './readCache.js'
import type { Registry } from './registry.js'
import path from 'node:path'
import type { Workbench } from './workbench.js'

/**
 * 노트를 옮길 때 링크를 풀고 다시 적는 규칙 (12/28). 모든 프로젝트와 라이브러리의 노트를 한 번 읽어 둔 것(World)에서 본다.
 * - 푸는 규칙은 화면과 같다: 프로젝트 노트의 [[이름]]은 그 프로젝트의 노트(제목 > 폴더 이름), 없으면 개념노트. 개념노트의 [[이름]]은 개념노트만.
 * - 적는 규칙: 그 자리에서 이름으로 그 노트에 닿으면 [[이름]], 아니면(다른 프로젝트 · 라이브러리에서 프로젝트 노트로 · 같은 이름에 가려짐) 앱 주소.
 *   같은 이름의 노트가 여럿이면 하나로 정해지는 이름(프로젝트는 폴더 이름, 라이브러리는 경로)을 쓴다.
 */
export interface WorldNote {
  rid: string
  /** 개념노트 id 또는 노트 본문 파일 */
  doc: string
  title: string
  /** 프로젝트 노트의 폴더 이름, 개념노트의 id */
  id: string
  type: 'note' | 'calc' | 'concept'
  file: string
  raw: string
  md: boolean
  locked: boolean
  /** 개념노트의 다른 이름 */
  aliases: string[]
}
export interface WorldProject { rid: string; title: string; wb: Workbench; notes: WorldNote[] }
export interface World { library: WorldNote[]; projects: Map<string, WorldProject>; index: ConceptIndex | null; /** 읽지 못한 프로젝트의 이름: 그 안의 링크는 모른다 */ unread: string[] }

const cachedRaw = fileCache((text) => text)
const conceptHead = fileCache((text, file) => { const m = metaOf(splitFrontmatter(text).fm, path.basename(file, '.md')); return { title: m.title, locked: m.locked, aliases: m.aliases } })

/** fresh면 캐시 없이 읽는다 (옮기기 직전). 읽지 못한 프로젝트는 빠진다 */
export function readWorld(registry: Registry, index: ConceptIndex | null, fresh = false): World {
  index?.refresh(fresh)
  const library = scanConceptFiles(registry.libraryPath, registry.researchPaths()).notes.flatMap((n): WorldNote[] => {
    try {
      const raw = fresh ? fs.readFileSync(n.file, 'utf8') : cachedRaw(n.file)
      const { title, locked, aliases } = fresh ? metaOf(splitFrontmatter(raw).fm, conceptBaseName(n.id)) : conceptHead(n.file)
      return [{ rid: LIBRARY_RID, doc: n.id, id: n.id, type: 'concept', title, locked, aliases, file: n.file, raw, md: true }]
    } catch { return [] }
  })
  const projects = new Map<string, WorldProject>()
  const unread: string[] = []
  for (const r of registry.list()) {
    if (!r.available) { unread.push(r.title); continue }
    try {
      const wb = registry.get(r.id)
      const notes = noteBodies(wb, fresh).map(({ row, body }): WorldNote => ({
        rid: r.id, doc: row.file, id: row.id, type: row.type, title: row.title, locked: row.locked === true, aliases: [], file: path.join(wb.repo, row.file), raw: body, md: row.format === 'md',
      }))
      projects.set(r.id, { rid: r.id, title: r.title, wb, notes })
    } catch { unread.push(r.title) }
  }
  return { library, projects, index, unread }
}

export const allNotes = (w: World): WorldNote[] => [...w.library, ...[...w.projects.values()].flatMap((p) => p.notes)]
export const sameNote = (a: Pick<WorldNote, 'rid' | 'doc'>, b: Pick<WorldNote, 'rid' | 'doc'>): boolean => a.rid === b.rid && (a.doc === b.doc || (a.rid !== LIBRARY_RID && sameNoteFile(a.doc, b.doc)))

/** 한 노트가 놓인 상태(옮기기 전 · 뒤)에서 링크를 풀고 적는다 */
export interface LinkView {
  /** 그 자리의 [[이름]]이 가리키는 노트 */
  wiki(rid: string, name: string): WorldNote | null
  /** 그 자리에서 이 노트를 가리키는 [[이름]]. 이름으로 닿을 수 없으면 null (앱 주소로 적는다) */
  name(rid: string, note: WorldNote): string | null
}

/** moved = 옮겨 간 노트 → 옮겨 온 노트. 비면 지금 그대로. 라이브러리로는 하나씩만 옮긴다 */
export function linkView(world: World, moved: ReadonlyMap<WorldNote, WorldNote> = new Map()): LinkView {
  const names = new Map<string, Map<string, WorldNote>>(), came = [...moved.values()]
  const own = (rid: string) => {
    let hit = names.get(rid)
    if (!hit) { hit = nameMap([...(world.projects.get(rid)?.notes ?? []).filter((n) => !moved.has(n)), ...came.filter((n) => n.rid === rid)]); names.set(rid, hit) }
    return hit
  }
  const byId = new Map(world.library.map((n) => [n.doc, n]))
  const cameConcept = came.find((n) => n.rid === LIBRARY_RID)
  const cameKeys = new Set(cameConcept ? [cameConcept.title, conceptBaseName(cameConcept.id), ...cameConcept.aliases].map(topicKey) : [])
  const concept = (name: string): WorldNote | null => {
    const hit = world.index && resolveLink(world.index, name)
    const note = hit ? byId.get(hit.id) : undefined
    if (note && !moved.has(note)) return note
    return cameConcept && (name.replace(/\.md$/, '') === cameConcept.id || cameKeys.has(topicKey(linkName(name)))) ? cameConcept : null
  }
  const wiki = (rid: string, name: string) => (rid === LIBRARY_RID ? undefined : own(rid).get(topicKey(linkName(name)))) ?? concept(name)
  return {
    wiki,
    name(rid, note) {
      if (note.rid === LIBRARY_RID) {
        const base = conceptBaseName(note.id)
        const name = note !== cameConcept ? (world.index ? linkTargetOf(world.index, note.id) : base)
          : conceptLinkTarget(note.id, world.library.some((n) => conceptBaseName(n.id).toLowerCase() === base.toLowerCase()))
        return !/[|#[\]\n^]/.test(name) && wiki(rid, name) === note ? name : null
      }
      return rid === note.rid ? nameOf(own(rid), note) : null
    },
  }
}

/** [이름](주소)가 가리키는 것. 노트면 World의 노트로 */
export function hrefTarget(world: World, at: Pick<WorldNote, 'rid' | 'doc'>, to: string): { note: WorldNote } | { other: NoteLinkTarget } | null {
  const hit = appLinkTarget(to) ?? (at.rid === LIBRARY_RID ? null : pathLinkTarget(at.rid, at.doc, to, world.projects.get(at.rid)?.notes.map((n) => n.doc) ?? []))
  if (!hit) return null
  const want = hit.kind === 'concept' ? { rid: LIBRARY_RID, doc: hit.id } : hit.kind === 'note' ? { rid: hit.rid, doc: hit.file } : null
  const note = want && (want.rid === LIBRARY_RID ? world.library : world.projects.get(want.rid)?.notes ?? []).find((n) => sameNote(n, want))
  return note ? { note } : { other: hit }
}

export const targetOfNote = (n: Pick<WorldNote, 'rid' | 'doc'>): NoteLinkTarget => (n.rid === LIBRARY_RID ? { kind: 'concept', id: n.doc } : { kind: 'note', rid: n.rid, file: n.doc })
