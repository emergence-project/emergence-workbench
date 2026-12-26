// 새 개념노트의 이름 겹침 검사 (new_concept, 12/25). conceptIndex.ts에서 떼어 냄 (구조 래칫)
import type { ConceptIndex, ConceptRow } from './conceptIndex.js'
import { topicKey } from './knowledge.js'

/** 색인 names 표의 한 줄 (타입 단언 대신 좁힌다) */
const isNameRow = (r: unknown): r is { key: string; id: string } =>
  typeof r === 'object' && r !== null && 'key' in r && typeof r.key === 'string' && 'id' in r && typeof r.id === 'string'

/**
 * 이 이름을 제목 · 다른 이름으로 이미 쓰는 노트 (new_concept의 겹침 검사, 12/25). resolve와 달리 링크 글로 풀지 않고(`#` · `/` · `.md`를 이름 그대로 본다),
 * 호환 글자(전각 ｇ, 합자 등)도 NFKC로 접어 같은 이름으로 본다
 */
export function nameOwner(index: ConceptIndex, name: string): ConceptRow | null {
  const fold = (s: string) => topicKey(s.normalize('NFKC'))
  const want = fold(name)
  if (!want) return null
  index.refresh()
  const hit = index.db.prepare('SELECT key, id FROM names ORDER BY rank').all().filter(isNameRow).find((r) => r.key === want || fold(r.key) === want)
  return hit ? index.rows([hit.id])[0] ?? null : null
}
