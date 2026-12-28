import { isConceptId } from '@rw/core'
import type { ConceptsLinked, LinkedConcept } from '@rw/core/contract/library'
import { WorkbenchError, type Workbench } from './workbench.js'
import { t } from './i18n.js'
import { editResearchYaml } from './researchYaml.js'


/**
 * 프로젝트 전체가 기대는 개념노트를 research.yaml의 concepts:에 넣거나 뺀다.
 * 노트가 없는 프로젝트(메인 노트만 있는 것)도 개념노트에 연결할 수 있게 한다.
 * 다른 칸과 주석은 그대로 둔다. workbench/ 안 파일만 쓴다.
 */
export function setProjectConcept(wb: Workbench, id: unknown, on: unknown): { concepts: string[] } {
  if (typeof id !== 'string' || !isConceptId(id)) throw new WorkbenchError(400, t(`개념노트 id가 올바르지 않음: ${String(id)}`, `Invalid concept note id: ${String(id)}`))
  if (typeof on !== 'boolean') throw new WorkbenchError(400, t('on(true·false)이 필요함', 'on (true or false) is required'))
  editResearchYaml(wb, (doc) => {
    const now = wb.readResearch().concepts
    const next = on ? (now.includes(id) ? now : [...now, id]) : now.filter((c) => c !== id)
    if (next.length === now.length && next.every((c, i) => c === now[i])) return false
    if (next.length) doc.set('concepts', doc.createNode(next, { flow: true }))
    else doc.delete('concepts')
  })
  return { concepts: wb.readResearch().concepts }
}

/**
 * 개념노트 여러 개를 한 번에 잇는다 (에이전트 도구 concept_link, 12/28 피드백 21:39). 더하기만 한다: 끊기는 화면의 「연결 끊기」뿐이다.
 * find가 찾지 못한 것이 하나라도 있으면 아무것도 쓰지 않는다. added = 이번에 이은 것, already = 이미 이어져 있던 것
 */
export function linkProjectConcepts(wb: Workbench, ids: readonly string[], find: (id: string) => LinkedConcept | undefined): ConceptsLinked {
  const found = ids.map(find)
  const missing = ids.filter((_, i) => !found[i])
  if (missing.length) throw new WorkbenchError(404, t(`개념노트가 없어 아무것도 연결하지 않음: ${missing.join(', ')}`, `Nothing was linked: no such concept note: ${missing.join(', ')}`))
  const asked = [...new Map(found.flatMap((c) => (c ? [[c.id, c] as const] : []))).values()]
  let added: LinkedConcept[] = []
  editResearchYaml(wb, (doc) => {
    const now = wb.readResearch().concepts
    added = asked.filter((c) => !now.includes(c.id))
    if (!added.length) return false
    doc.set('concepts', doc.createNode([...now, ...added.map((c) => c.id)], { flow: true }))
  })
  return { added, already: asked.filter((c) => !added.includes(c)) }
}
