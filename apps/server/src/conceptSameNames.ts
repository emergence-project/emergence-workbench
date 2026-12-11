import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { topicKey } from '@rw/core'
import type { ConceptSameName } from '@rw/core/contract/concepts'

/**
 * 같은 이름 (명세 83): 둘 이상의 노트가 같은 key를 이름(제목 · 다른 이름 · 파일 이름)으로 쓰는 묶음, 이름순.
 * opens는 [[이름]]이 여는 노트: ConceptIndex.resolve와 같은 질의로 고른다(고르는 차례는 바꾸지 않고 알리기만 한다).
 * db는 ConceptIndex의 색인 (names: key · id · rank 0 제목 / 1 다른 이름 / 2 파일 이름)
 */
const Keys = z.array(z.object({ key: z.string() }))
const Opens = z.object({ id: z.string() }).optional()
const Rows = z.array(z.object({ rank: z.number(), id: z.string(), title: z.string(), aliases: z.string() }))
const Aliases = z.array(z.string()).catch([])
const HOW = ['title', 'alias', 'id'] as const

export function sameNameGroups(db: DatabaseSync): ConceptSameName[] {
  const keys = Keys.parse(db.prepare('SELECT key FROM names GROUP BY key HAVING count(DISTINCT id) > 1').all()).map((r) => r.key)
  const opensQ = db.prepare('SELECT id FROM names WHERE key = ? ORDER BY rank LIMIT 1')
  const rowsQ = db.prepare('SELECT m.rank, n.id, n.title, n.aliases FROM names m JOIN notes n ON n.id = m.id WHERE m.key = ? ORDER BY m.rank, n.title COLLATE NOCASE, n.id')
  const out: ConceptSameName[] = []
  for (const key of keys) {
    const opens = Opens.parse(opensQ.get(key))?.id
    const rows = Rows.parse(rowsQ.all(key))
    const nameOf = (r: z.infer<typeof Rows>[number]) => r.rank === 0 ? r.title : r.rank === 1 ? Aliases.parse(parseJson(r.aliases)).find((a) => topicKey(a) === key) ?? key : r.id
    const notes = rows.map((r) => ({ id: r.id, title: r.title, how: HOW[r.rank] ?? 'id', opens: r.id === opens }))
    notes.sort((a, b) => Number(b.opens) - Number(a.opens))
    const named = rows.find((r) => r.id === opens) ?? rows[0]
    if (named) out.push({ name: nameOf(named), notes })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

const parseJson = (s: string): unknown => { try { return JSON.parse(s) } catch { return null } }
