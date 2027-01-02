// 기댄 글이 바뀐 정본 (명세 156 7절 PR 7, C23 · C30~C32): 「확인함」인 노트가 링크한 노트 · 개념노트의 본문이 확인한 뒤에 바뀌었는지.
// 확인할 때 링크한 글마다 본문 해시를 note.yaml checked.leans에 적고(leanMarks), 지금 본문의 해시와 견준다: 확인한 날 안에 바뀐 글도 알린다.
// 해시를 적지 않은 글(옛 확인, 확인한 뒤에 생긴 링크)은 확인한 날까지의 본문을 버전 기록에서 꺼내 지금 본문과 견준다.
import fs from 'node:fs'
import path from 'node:path'
import { conceptFileOf, sameNoteFile } from '@rw/core'
import type { NoteLeans } from '@rw/core/contract/notes'
import { bodyHash, splitFrontmatter, type LeanMark, type LeanRecord } from './conceptNotes.js'
import { fileHistory, textAt } from './fileHistory.js'
import { localDate } from './fsutil.js'
import { canonLinks, noteLinks, type ConceptLookup, type LinkPlace } from './noteList.js'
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

/** 읽은 본문 해시: 파일과 고친 때 · 크기가 같으면 다시 읽지 않는다 (노트 목록을 볼 때마다 기댄 글을 모두 견준다) */
const hashes = new Map<string, string>()

/** 지금 그 글의 본문 해시. 읽지 못하면 null. fresh면 파일을 꼭 다시 읽는다 (확인을 적을 때) */
function hashNow(root: string, rel: string, fresh = false): string | null {
  const abs = path.join(root, rel)
  try {
    const st = fs.statSync(abs), key = [abs, st.mtimeMs, st.ctimeMs, st.size].join('\0')
    const known = fresh ? undefined : hashes.get(key)
    if (known !== undefined) return known
    const hash = hashIn(fs.readFileSync(abs, 'utf8'))
    if (hashes.size >= SEEN_MAX) hashes.clear()
    hashes.set(key, hash)
    return hash
  } catch { return null }
}

/**
 * 「확인함」을 누르는 지금, 이 노트의 본문이 링크한 노트 · 개념노트마다의 본문 해시 (noteList.ts writeNoteHead가 checked.leans에 적는다).
 * 읽지 못한 글(지워진 노트, 닫힌 프로젝트, 라이브러리 없음)은 뺀다: 그 글은 확인한 날로 견준다. 적기 직전이므로 노트를 새로 읽는다
 */
export function leanMarks(wb: Workbench, file: string, concepts: ConceptLookup | null, place: LinkPlace, library: string | undefined): LeanMark[] {
  const links = noteLinks(wb, file, concepts, place, true)
  return [
    ...links.notes.flatMap((n): LeanMark[] => {
      const at = n.project ? place.other?.(n.project.rid) : wb, hash = at ? hashNow(at.repo, n.file, true) : null
      return hash ? [{ note: n.file, ...(n.project && { project: n.project.rid }), hash }] : []
    }),
    ...links.bodyConcepts.flatMap((c): LeanMark[] => { const hash = library ? hashNow(library, conceptFileOf(c.id), true) : null; return hash ? [{ concept: c.id, hash }] : [] }),
  ]
}

/** 확인할 때 이 글에 적은 해시. 노트의 경로는 확인할 때의 것이라, 그 뒤 주제 폴더 사이를 옮긴 노트도 같은 글로 본다 */
const markOf = (leans: LeanRecord, to: Changed): string | undefined =>
  leans.marks?.find((m) => to.kind === 'concept' ? 'concept' in m && m.concept === to.id : 'note' in m && sameNoteFile(m.note, to.file) && m.project === to.project?.rid)?.hash

/** 기댄 글이 바뀐 「확인함」 노트와 그 글들 (최근 고친 것부터) */
export async function noteLeans(wb: Workbench, concepts: ConceptLookup | null, place: LinkPlace, library: string | undefined): Promise<Lean[]> {
  const asks = canonLinks(wb, concepts, place).flatMap(({ row, notes, concepts: linked, leans }) => {
    // 해시가 없는 글을 견줄 날: 확인한 날만 옮긴 확인이면 그 앞의 날 (checked.leansAt)
    const day = leans.since ?? row.reviewedAt
    if (!day) return []
    return [
      ...notes.flatMap((n) => { const at = n.project ? place.other?.(n.project.rid) : wb; return at ? [{ file: row.file, day, root: at.repo, rel: n.file, to: { kind: 'note' as const, ...n } }] : [] }),
      ...(library ? linked.map((c) => ({ file: row.file, day, root: library, rel: conceptFileOf(c.id), to: { kind: 'concept' as const, id: c.id, title: c.title } })) : []),
    ].map((a) => ({ ...a, mark: markOf(leans, a.to) }))
  })
  const hits = new Map<string, { to: Changed; mtime: number }[]>()
  for (let i = 0; i < asks.length; i += AT_ONCE) {
    await Promise.all(asks.slice(i, i + AT_ONCE).map(async (a) => {
      // 확인할 때 적은 해시가 있으면 글로 견준다. 읽지 못한 글은 알리지 않는다
      const changed = a.mark ? (hashNow(a.root, a.rel) ?? a.mark) !== a.mark : await bodyChangedAfter(a.root, a.rel, a.day).catch(() => false)
      if (!changed) return
      const mtime = await fs.promises.stat(path.join(a.root, a.rel)).then((s) => s.mtimeMs, () => 0)
      hits.set(a.file, [...(hits.get(a.file) ?? []), { to: a.to, mtime }])
    }))
  }
  return [...hits].map(([file, list]) => ({ file, changed: list.sort((a, b) => b.mtime - a.mtime).map((x) => x.to) }))
}
