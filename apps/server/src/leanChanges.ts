// 기댄 글이 바뀐 정본 (명세 156 7절 PR 7, C23): 「확인함」인 노트가 링크한 노트 · 개념노트의 본문이 확인한 날 뒤에 바뀌었는지.
// 저장하는 칸은 없다. 링크한 글의 확인한 날까지의 본문을 버전 기록에서 꺼내 지금 본문과 견준다.
import fs from 'node:fs'
import path from 'node:path'
import { conceptFileOf } from '@rw/core'
import type { NoteLeans } from '@rw/core/contract/notes'
import { bodyHash, splitFrontmatter } from './conceptNotes.js'
import { fileHistory, textAt } from './fileHistory.js'
import { localDate } from './fsutil.js'
import { canonLinks, type ConceptLookup, type LinkPlace } from './noteList.js'
import type { Workbench } from './workbench.js'

type Lean = NoteLeans['leans'][number]
type Changed = Lean['changed'][number]

/** 한 번에 읽는 글 수 (하나에 git 두 번) */
const AT_ONCE = 8
/** 견준 결과: 파일과 고친 때, 확인한 날이 같으면 다시 읽지 않는다 */
const seen = new Map<string, boolean>()
const SEEN_MAX = 5_000

const hashIn = (text: string) => bodyHash(splitFrontmatter(text).body)

/**
 * 이 글의 본문이 그 날 뒤에 바뀌었는지. 날짜로만 견주므로 확인한 날 안에 바뀐 것은 세지 않는다.
 * 머리말만 바뀐 것(확인 · 분류 · 제목 칸)과, 바뀌었다가 그대로 돌아온 것은 바뀐 것이 아니다.
 * 확인한 날까지의 기록이 없으면(확인한 뒤에 처음 올린 글) 처음 올린 글을 확인한 때의 글로 본다. 기록이 없는 글은 견줄 수 없어 알리지 않는다
 */
export async function bodyChangedAfter(root: string, rel: string, day: string): Promise<boolean> {
  const abs = path.join(root, rel)
  let mtime: number
  try { mtime = fs.statSync(abs).mtimeMs } catch { return false }
  if (localDate(new Date(mtime)) <= day) return false
  const key = [abs, mtime, day].join('\0')
  const known = seen.get(key)
  if (known !== undefined) return known
  const { commits } = await fileHistory(root, rel)
  const base = commits.find((c) => localDate(new Date(c.at)) <= day) ?? commits.at(-1)
  if (!base) return false
  const changed = hashIn(await textAt(root, base.hash, base.path)) !== hashIn(await fs.promises.readFile(abs, 'utf8').catch(() => ''))
  if (seen.size >= SEEN_MAX) seen.clear()
  seen.set(key, changed)
  return changed
}

/** 기댄 글이 바뀐 「확인함」 노트와 그 글들 (최근 고친 것부터) */
export async function noteLeans(wb: Workbench, concepts: ConceptLookup | null, place: LinkPlace, library: string | undefined): Promise<Lean[]> {
  const asks = canonLinks(wb, concepts, place).flatMap(({ row, notes, concepts: linked }) => {
    const day = row.reviewedAt
    if (!day) return []
    return [
      ...notes.flatMap((n) => { const at = n.project ? place.other?.(n.project.rid) : wb; return at ? [{ file: row.file, day, root: at.repo, rel: n.file, to: { kind: 'note' as const, ...n } }] : [] }),
      ...(library ? linked.map((c) => ({ file: row.file, day, root: library, rel: conceptFileOf(c.id), to: { kind: 'concept' as const, id: c.id, title: c.title } })) : []),
    ]
  })
  const hits = new Map<string, { to: Changed; mtime: number }[]>()
  for (let i = 0; i < asks.length; i += AT_ONCE) {
    await Promise.all(asks.slice(i, i + AT_ONCE).map(async (a) => {
      if (!await bodyChangedAfter(a.root, a.rel, a.day).catch(() => false)) return
      const mtime = await fs.promises.stat(path.join(a.root, a.rel)).then((s) => s.mtimeMs, () => 0)
      hits.set(a.file, [...(hits.get(a.file) ?? []), { to: a.to, mtime }])
    }))
  }
  return [...hits].map(([file, list]) => ({ file, changed: list.sort((a, b) => b.mtime - a.mtime).map((x) => x.to) }))
}
