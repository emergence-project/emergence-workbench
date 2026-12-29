import type { SubjectCount, SubjectTree } from './api/subjects'
import { t } from './i18n'
/** 분류 경로마다 하위 분류를 묶는다. count는 자기 노트와 모든 자손의 합이다. */
export interface SubjNode { name: string; path: string; count: number; kids: SubjNode[]; model?: 'ids' }
export function subjectTree(list: SubjectCount[]): SubjNode[] {
  if (list.some((s) => s.model === 'ids')) {
    const nodes = new Map(list.map((s) => [s.subject, { name: s.name ?? s.subject, path: s.subject, count: s.count, kids: [] as SubjNode[], model: 'ids' as const }]))
    const roots: SubjNode[] = []
    for (const s of list) { const node = nodes.get(s.subject)!; const parent = s.parent ? nodes.get(s.parent) : undefined; if (parent) parent.kids.push(node); else roots.push(node) }
    return roots
  }
  const root: SubjNode = { name: '', path: '', count: 0, kids: [] }
  for (const { subject, count } of list) {
    let node = root
    const parts = subject ? subject.split(' › ') : [t('분류 없음', 'No subject')]
    parts.forEach((part, i) => {
      const path = subject ? parts.slice(0, i + 1).join(' › ') : ''
      let kid = node.kids.find((k) => k.path === path)
      if (!kid) { kid = { name: part, path, count: 0, kids: [] }; node.kids.push(kid) }
      kid.count += count
      node = kid
    })
  }
  return root.kids
}
export function findSubject(nodes: SubjNode[], path: string): SubjNode | undefined {
  for (const node of nodes) {
    if (node.path === path) return node
    if (path.startsWith(`${node.path}${node.model === 'ids' ? '/' : ' › '}`)) return findSubject(node.kids, path)
  }
}
/** 목록에 보일 분류 이름 (명세 165): 분류마다 큰 주제와 맨 아래 분류, 겹치는 이름은 한 번. 분류 나무가 없으면 머리말 subject 글에서 */
export function subjectNames(row: { subject: string; subjects?: string[] }, tree: SubjectTree | null): string[] {
  const paths = tree?.enabled
    ? (row.subjects ?? []).map((id) => [id.split('/')[0]!, id].map((x) => tree.items.find((s) => s.id === x)?.name))
    : row.subject ? [row.subject.split(' › ')] : []
  return [...new Set(paths.flatMap((p) => [p[0], p.at(-1)]))].filter((n): n is string => !!n)
}
