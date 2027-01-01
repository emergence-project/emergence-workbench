// 지식 점검의 자세한 칸 (GET /api/concepts/brief?detail=1, MCP library_check). 첫 화면의 수와 같은 색인 위에서 센다.
// 비어 있음 · 출처 없음 · 끊긴 링크 · 읽지 않은 파일의 정의는 여기 두지 않는다(conceptIndex.ts ISSUE_SQL · unreadFiles). 여기는 첫 화면에 없는 것만:
// 끊긴 링크의 이름, 다른 개념노트가 가리키지 않는 노트, 분류 나무(subjects.yaml)에 없는 분류
import { z } from 'zod'
import type { ConceptBriefDetail } from '@rw/core/contract/concepts'
import { KNOWN, type ConceptIndex } from './conceptIndex.js'
import { readSubjects } from './subjects.js'

const LinkRow = z.object({ id: z.string(), name: z.string() })
const TargetRow = z.object({ id: z.string() })
const SubjectRow = z.object({ id: z.string(), subjects: z.string().nullable() })

export function conceptGaps(index: ConceptIndex): ConceptBriefDetail {
  index.refresh()
  const rows = (sql: string) => index.db.prepare(sql).all()

  const brokenLinks = new Map<string, string[]>()
  for (const { id, name } of z.array(LinkRow).parse(rows(`SELECT n.id, l.name FROM links l JOIN notes n ON n.id = l.src
    WHERE ${KNOWN} AND NOT EXISTS (SELECT 1 FROM names m WHERE m.key = l.key) ORDER BY n.title COLLATE NOCASE, n.id, l.name`))) brokenLinks.set(id, [...(brokenLinks.get(id) ?? []), name])

  // 링크가 여는 노트를 고르는 법은 ConceptIndex.links와 같다 (제목 > 별칭 > 파일 이름). 자기 자신을 가리키는 링크는 세지 않는다
  const noIncoming = z.array(TargetRow).parse(rows(`WITH hit AS (SELECT l.src, (SELECT id FROM names WHERE names.key = l.key ORDER BY rank LIMIT 1) AS id FROM links l WHERE l.src NOT IN (SELECT id FROM notes WHERE study_note <> ''))
    SELECT n.id FROM notes n WHERE ${KNOWN} AND n.id NOT IN (SELECT id FROM hit WHERE id IS NOT NULL AND id <> src) ORDER BY n.title COLLATE NOCASE, n.id`)).map((r) => r.id)

  // 색인은 나무에 없는 분류가 하나라도 든 노트를 「분류 없음」으로 둔다(acceptedSubjects): 그 노트들의 머리말만 다시 본다
  const tree = readSubjects(index.lib)
  const known = new Set(tree.items.map((s) => s.id))
  const unknown = new Map<string, string[]>()
  if (tree.enabled) for (const r of z.array(SubjectRow).parse(rows(`SELECT n.id, json_extract(d.knowledge, '$.fm.subjects') AS subjects FROM notes n JOIN note_details d ON d.id = n.id
    WHERE ${KNOWN} AND n.subjects = '[]' AND json_type(d.knowledge, '$.fm.subjects') = 'array' ORDER BY n.title COLLATE NOCASE, n.id`))) {
    const listed: unknown = JSON.parse(r.subjects ?? '[]')
    for (const s of new Set(Array.isArray(listed) ? listed : [])) if (typeof s === 'string' && !known.has(s)) unknown.set(s, [...(unknown.get(s) ?? []), r.id])
  }

  return {
    brokenLinks: [...brokenLinks].map(([id, names]) => ({ id, names })),
    noIncoming: { count: noIncoming.length, ids: noIncoming },
    unknownSubjects: tree.enabled ? [...unknown].map(([subject, ids]) => ({ subject, ids })).sort((a, b) => a.subject.localeCompare(b.subject)) : null,
  }
}
