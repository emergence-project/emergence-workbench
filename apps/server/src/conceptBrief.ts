import { registryStamp } from './projectReadCache.js'
// 지식 첫 화면 (라이브러리 L1, requirements §8.1 "라이브러리 첫 화면" · "지식 점검 기준" · "규모 대비")
// 개념노트 파일을 요청마다 다 읽지 않고 색인 위에서 센다. 프로젝트 노트는 등록한 연구마다 읽는다 (연구 수는 적다).
import { KNOWN, type ConceptIndex } from './conceptIndex.js'
import { conceptGaps } from './conceptGaps.js'
import { nonEnglishTitles } from './conceptTitles.js'
import { readLearn } from './learn.js'
import { projectConceptRefs } from './noteList.js'
import { resolveLink } from './conceptLinks.js'
import type { Registry } from './registry.js'

export type { IdCount, ConceptBrief } from '@rw/core/contract/concepts'
import type { IdCount, ConceptBrief, SameName } from '@rw/core/contract/concepts'
import { topicKey } from '@rw/core'

const ofIds = (ids: string[]): IdCount => ({ count: ids.length, ids })

/** 프로젝트별 직접 사용만 모은다. 전제 한 단계는 usedConcepts에서만 더한다. */
const directCache = new WeakMap<Registry, { index: ConceptIndex; stamp: string; projects: Record<string, string[]> }>()
export function directConceptProjects(registry: Registry, index: ConceptIndex): Record<string, string[]> {
  index.refresh()
  const stamp = `${index.revision}:${registryStamp(registry)}`
  const hit = directCache.get(registry)
  if (hit?.index === index && hit.stamp === stamp) return hit.projects
  const projects: Record<string, string[]> = Object.create(null)
  for (const r of registry.list().filter((x) => x.available)) {
    let refs: { names: string[]; ids: string[] }
    try { refs = projectConceptRefs(registry.get(r.id)) } catch { continue }
    const direct = new Set(refs.ids)
    for (const n of refs.names) { const hit = resolveLink(index, n); if (hit) direct.add(hit.id) }
    for (const id of index.checkStates([...direct]).keys()) (projects[id] ??= []).push(r.title)
  }
  directCache.set(registry, { index, stamp, projects })
  return projects
}

/**
 * 연구가 쓰는 개념노트: 프로젝트 노트 · 원고가 링크한 개념노트(본문 [[링크]], 머리말 concepts:, research.yaml concepts:)와
 * 그 노트가 링크한 전제 한 단계. 색인에 없는 id는 뺀다.
 */
export function usedConcepts(registry: Registry, index: ConceptIndex, projects = directConceptProjects(registry, index)): string[] {
  const first = Object.keys(projects)
  return [...new Set([...first, ...index.linkedFrom(first)])].sort()
}

/** 첫 화면과 목록의 점검 조건 정본. projects를 받으면 연구 파일은 다시 읽지 않는다. */
export function conceptChecks(registry: Registry, index: ConceptIndex, lib: string, projects = directConceptProjects(registry, index)): ConceptBrief['check'] {
  const used = usedConcepts(registry, index, projects)
  const states = index.checkStates(used)
  let items: ReturnType<typeof readLearn>['items'] = []
  try { items = readLearn(lib).items } catch { /* to-learn.yaml을 못 읽으면 초안 검토 0 */ }
  const linked = items.filter((i) => i.concept)
  const learnStates = index.checkStates([...new Set(linked.map((i) => i.concept!))])
  const drafts = linked.filter((i) => learnStates.has(i.concept!) && learnStates.get(i.concept!) !== 'ok')
  return {
    used: used.length,
    unchecked: ofIds(used.filter((id) => states.get(id) === 'none')),
    changedAfterCheck: ofIds(used.filter((id) => states.get(id) === 'changed')),
    draftsToReview: { ...ofIds(drafts.map((i) => i.id)), concepts: [...new Set(drafts.map((i) => i.concept!))] },
    unreadFiles: index.unreadFiles(),
    sameNames: sameNames(index),
    nonEnglishTitles: nonEnglishTitles(index, lib),
  }
}

export function conceptBrief(registry: Registry, index: ConceptIndex, lib: string, recentLimit = 8, detail = false): ConceptBrief {
  const issues = index.issues()
  return {
    total: index.count(),
    recent: index.recent(recentLimit).map(({ id, title, subject, mtime }) => ({ id, title, subject, mtime })),
    check: conceptChecks(registry, index, lib),
    stats: {
      empty: ofIds(issues.empty), emptySection: ofIds(issues.emptySection), todo: ofIds(issues.todo),
      brokenLink: ofIds(issues.brokenLink), noSource: ofIds(issues.noSource), unknownCite: ofIds(issues.unknownCite),
    },
    ...(detail && { detail: conceptGaps(index) }),
  }
}

/**
 * 점검의 같은 이름 (명세 83): 두 노트 이상이 같은 이름 key를 가진 곳을 이름마다 묶는다.
 * name은 비교용 key(소문자)가 아니라 노트에 적힌 글자 그대로다: 차례가 가장 앞선 노트의 제목 · 별칭 · 파일 이름 (「PG」가 「pg」로 보이지 않게).
 */
export function sameNames(index: ConceptIndex): SameName[] {
  const out = new Map<string, SameName>()
  index.refresh()
  // rank: 제목 0 · 별칭 1 · 파일 이름 2. to는 [[그 이름]]이 여는 노트: ConceptIndex.resolve와 같은 질의
  const rows = index.db.prepare(`SELECT m.key, m.rank, n.id, n.title, n.aliases, (SELECT id FROM names WHERE key = m.key ORDER BY rank LIMIT 1) AS "to" FROM names m JOIN notes n ON n.id = m.id
    WHERE ${KNOWN} AND m.key IN (SELECT m.key FROM names m JOIN notes n ON n.id = m.id WHERE ${KNOWN} GROUP BY m.key HAVING count(*) > 1) ORDER BY m.key, m.rank, n.id`).all() as { key: string; rank: number; id: string; title: string; aliases: string; to: string }[]
  for (const r of rows) {
    const g = out.get(r.key) ?? { name: written(r), to: r.to, notes: [] }
    g.notes.push({ id: r.id, title: r.title, as: (['title', 'alias', 'id'] as const)[r.rank]! })
    out.set(r.key, g)
  }
  return [...out.values()]
}

/** names 줄의 이름을 노트에 적힌 글자로: 제목 · 그 key의 별칭 · 파일 이름 */
function written(r: { key: string; rank: number; id: string; title: string; aliases: string }): string {
  if (r.rank === 0) return r.title
  if (r.rank === 2) return r.id
  let aliases: unknown
  try { aliases = JSON.parse(r.aliases) } catch { aliases = [] }
  const hit = Array.isArray(aliases) ? aliases.find((a): a is string => typeof a === 'string' && topicKey(a) === r.key) : undefined
  return hit ?? r.key
}
