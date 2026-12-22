// 「노트에 반영」 (명세 109, 규칙의 정본은 명세 102 절 9): 사용자가 승인한 주장을 고른 노트와 절에 넣는다.
// - 에이전트를 부르지 않는다. 넣는 글은 core claimParagraph 하나가 만들고, 이 파일은 글의 꼴이 아니라 출처 링크만 읽는다.
// - 쓰기 직전에 고른 주장의 전체 지문과 노트의 hash를 다시 본다. 하나라도 어긋나면 아무것도 쓰지 않는다.
// - 반영 표시는 저장하지 않는다: 노트 본문의 출처 링크에서 계산한다.
import path from 'node:path'
import YAML from 'yaml'
import { canPutInNote, claimLinks, claimLinkState, claimParagraph, frontMatter, markHash, refKey, withoutCode, type ClaimLink, type ClaimLinkState, type ClaimRef } from '@rw/core'
import type { z } from 'zod'
import type * as N from '@rw/core/contract/claimNotes'
import { ClaimMark, type Claim } from '@rw/core/contract/tasks'
import { listEdits, splitBlocks, targetKey, userWrite, type AgentEditStore, type TargetIo } from './agentEdits.js'
import { git, GIT_TIMEOUT } from './git.js'
import { hashOf } from './fsutil.js'
import { currentLang, t as tl } from './i18n.js'
import { noteBodies, noteBody } from './noteList.js'
import { compareMark, planClaims, takePrints, unmoved } from './taskMarks.js'
import { readFormat2 } from './taskReport2.js'
import { taskPath } from './tasks.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'

type Task2 = ReturnType<typeof readFormat2>
export interface NoteCtx { wb: Workbench; rid: string; library: string | undefined; io: TargetIo; store: AgentEditStore }

// ── 절 ──────────────────────────────────────────────────────────────

interface Head { level: number; title: string; start: number }
/** 글의 제목들 (## 제목). 머리말과 코드 안의 # 줄은 제목이 아니다 */
function headings(text: string): Head[] {
  const out: Head[] = []
  let at = 0
  for (const line of withoutCode(text).split('\n')) {
    // 가린 줄로 제목인지 보고(코드 안의 #은 빈칸이다), 이름은 원래 글에서 읽는다
    const m = /^#{1,6}[ \t]/.test(line) ? /^(#{1,6})[ \t]+(\S.*?)(?:[ \t]+#+)?[ \t]*\r?$/.exec(text.slice(at, at + line.length)) : null
    if (m) out.push({ level: m[1]!.length, title: m[2]!.replace(/\s*\\label\{[^}]*\}/g, ''), start: at })
    at += line.length + 1
  }
  return out
}

/** 고를 절들: 같은 제목은 상위 절 경로로 가른다 (「결과 › 오차」) */
export function noteSections(text: string): { at: number; path: string }[] {
  const stack: Head[] = []
  return headings(text).map((h, at) => {
    while (stack.length && stack.at(-1)!.level >= h.level) stack.pop()
    stack.push(h)
    return { at, path: stack.map((x) => x.title).join(' › ') }
  })
}

/** 문단들을 고른 절의 끝(다음 같은 단계나 상위 제목 바로 앞), 절이 없으면 글 끝에 넣는다. 있던 글의 바이트는 그대로다 */
export function insertParagraphs(text: string, section: number | undefined, paragraphs: readonly string[]): string {
  let pos = text.length
  if (section !== undefined) {
    const all = headings(text), head = all[section]
    if (!head) throw new WorkbenchError(404, tl('고른 절이 노트에 없습니다.', 'The chosen section is not in the note.'))
    pos = all.slice(section + 1).find((h) => h.level <= head.level)?.start ?? text.length
  }
  const before = text.slice(0, pos), after = text.slice(pos)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const gap = !before.trim() || /\n[ \t]*\r?\n[ \t]*$/.test(before) ? '' : before.endsWith('\n') ? eol : eol + eol
  const next = `${before}${gap}${paragraphs.join(eol + eol)}${eol}${after ? eol : ''}${after}`
  // 닫지 않은 코드 울타리 안에 들어가면 출처 링크로 읽히지 않는다
  if (claimLinks(next).length !== claimLinks(text).length + paragraphs.length) throw new WorkbenchError(409, tl('그 자리에 넣으면 문단이 코드 안에 들어갑니다. 노트에 닫지 않은 코드 울타리(```)가 있는지 봐 주세요.', 'The paragraph would land inside code there. Check the note for a code fence (```) that is not closed.'))
  return next
}

// ── 넣기 전 확인 ────────────────────────────────────────────────────

const WHY: Record<Exclude<ClaimLinkState, 'ok' | 'gone' | 'old'>, () => string> = {
  recheck: () => tl('재확인이 필요합니다. 다시 보고 승인해 주세요', 'it needs a recheck. Look again and approve it'),
  dropped: () => tl('폐기한 주장입니다', 'it was dropped'),
  replaced: () => tl('다른 주장으로 바뀌었습니다', 'it was replaced by another claim'),
  unable: () => tl('근거를 판정 때와 비교하지 못했습니다', 'its evidence could not be compared with the verdict'),
}
const blocked = (id: string, why: string) => new WorkbenchError(409, tl(`주장 ${id}: ${why}. 아무것도 쓰지 않았습니다.`, `Claim ${id}: ${why}. Nothing was written.`))

/** 주장들을 넣어도 되는지 전체 지문으로 확인하고, 그대로면 write를 부른다. 해시하는 동안 작업이나 근거가 바뀌어도 쓰지 않는다 */
async function checked<T>({ wb, library }: NoteCtx, id: string, seen: readonly { id: string; mark: string }[], write: (task: Task2, claims: { claim: Claim; ref: ClaimRef }[]) => T): Promise<T> {
  if (new Set(seen.map((c) => c.id)).size !== seen.length) throw new WorkbenchError(400, tl('같은 주장이 두 번 들었습니다.', 'The same claim is listed twice.'))
  const plan = () => {
    const task = readFormat2(wb, id)
    const claims = seen.map(({ id: cid }) => {
      const c = task.v2.claims.find((x) => x.id === cid)
      if (!c) throw new WorkbenchError(404, tl(`없는 주장: ${cid}`, `No such claim: ${cid}`))
      return c
    })
    return { task, claims, plans: planClaims(wb, id, claims, library) }
  }
  const first = plan()
  const prints = await takePrints(first.plans, true)
  // 여기부터 동기: 확인하고 바로 쓴다
  const last = plan()
  const moved = () => new ConflictError(tl('그사이 주장이나 근거가 바뀌었습니다. 다시 보고 눌러 주세요. 아무것도 쓰지 않았습니다.', 'The claim or its evidence changed in the meantime. Look again and retry. Nothing was written.'), last.task.v2.reportHash)
  if (JSON.stringify([last.claims, last.plans]) !== JSON.stringify([first.claims, first.plans])) throw moved()
  last.claims.forEach((c, i) => {
    const print = prints[i]!
    if (!unmoved(print)) throw moved()
    const { result } = compareMark(wb, c, print)
    if (!canPutInNote(c, result)) {
      const s = claimLinkState(c, c.mark ? markHash(c.mark) : '', result)
      throw blocked(c.id, c.verdict !== 'approve' && s !== 'dropped' && s !== 'replaced' ? tl('승인한 주장이 아닙니다', 'it is not approved') : s === 'ok' || s === 'gone' || s === 'old' ? WHY.unable() : WHY[s]())
    }
    if (markHash(c.mark!) !== seen[i]!.mark) throw moved()
  })
  return write(last.task, last.claims.map((claim) => ({ claim, ref: { task: id, claim: claim.id, mark: markHash(claim.mark!) } })))
}

function mdNote(wb: Workbench, file: string) {
  const note = noteBody(wb, file)
  if (note.row.format !== 'md') throw new WorkbenchError(400, tl('Markdown 노트에만 반영합니다.', 'Claims go only into Markdown notes.'))
  return note
}

const same = (l: ClaimRef, r: ClaimRef) => l.task === r.task && l.claim === r.claim

/** 넣기: 주장마다 문단 하나 */
export function putInNote(ctx: NoteCtx, id: string, body: z.output<typeof N.PutInNoteBody>): Promise<N.NotePut> {
  return checked(ctx, id, body.claims, (task, claims) => {
    const { row } = mdNote(ctx.wb, body.file)
    return userWrite(ctx.io, ctx.store, { kind: 'note', rid: ctx.rid, file: row.file }, body.baseHash, task.agent, (text) => {
      const had = new Set(claimLinks(text).map(refKey))
      for (const { claim, ref } of claims) if (had.has(refKey(ref))) throw blocked(claim.id, tl('같은 판이 이미 이 노트에 있습니다', 'this version is already in the note'))
      return insertParagraphs(text, body.section, claims.map(({ claim, ref }) => claimParagraph(task.title, claim, ref, currentLang())))
    })
  })
}

// ── 다시 반영 ───────────────────────────────────────────────────────

type Past = Pick<Claim, 'statement' | 'condition'> & { title: string }
const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** 옛 판의 주장 글: 작업 파일은 지금 판의 지문만 갖고 있어 git 이력에서 찾는다. 없으면(커밋하지 않음 · git 밖) 비운다 → 글을 바꾸지 않는 쪽으로 간다 */
async function pastClaims(wb: Workbench, task: string, want: ReadonlySet<string>): Promise<Map<string, Past>> {
  const found = new Map<string, Past>()
  if (!want.size) return found
  try {
    const file = path.relative(wb.repo, taskPath(wb, task)).split(path.sep).join('/')
    const commits = (await git(wb.repo, ['log', '--format=%H', '-n', '100', '--', file], { timeout: GIT_TIMEOUT.read })).split('\n').filter(Boolean)
    for (const c of commits) {
      let front: unknown
      try { front = YAML.parse(frontMatter(await git(wb.repo, ['show', `${c}:./${file}`], { timeout: GIT_TIMEOUT.read }))?.yaml ?? '') } catch { continue }
      if (!isRec(front) || !Array.isArray(front.claims)) continue
      for (const x of front.claims) {
        const mark = isRec(x) ? ClaimMark.safeParse(x.mark) : undefined
        if (!isRec(x) || !mark?.success || typeof x.id !== 'string' || typeof x.statement !== 'string') continue
        const key = refKey({ task, claim: x.id, mark: markHash(mark.data) })
        if (want.has(key) && !found.has(key)) found.set(key, { title: String(front.title ?? ''), statement: x.statement, ...(typeof x.condition === 'string' && { condition: x.condition }) })
      }
      if (found.size === want.size) break
    }
  } catch { /* git 밖 */ }
  return found
}

const tidy = (s: string) => s.replace(/[ \t]+(?=\r?\n|$)/g, '').replace(/\r\n/g, '\n').trim()

/** 문단 전체가 그 판으로 만든 처음 꼴과 글자까지 같은가 (줄 끝 빈칸과 줄바꿈 꼴은 저장할 때 다듬어질 수 있어 보지 않는다) */
const untouched = (block: string, ref: ClaimRef, versions: readonly (Past | undefined)[]): boolean =>
  versions.some((v) => v && (['ko', 'en'] as const).some((lang) => tidy(block) === claimParagraph(v.title, v, ref, lang)))

/** 글에서 그 주장의 다른 판 링크마다, 그 링크가 든 문단과 손대지 않은 처음 꼴인지 */
function staleSpots(text: string, now: ClaimRef, task: Task2, claim: Claim, past: ReadonlyMap<string, Past>) {
  const links = claimLinks(text).filter((l) => same(l, now) && l.mark !== now.mark)
  let start = 0
  const blocks = splitBlocks(text).map((b) => { const s = start; start += b.length; return { start: s, end: start, text: b } })
  return links.map((link) => {
    const block = blocks.find((b) => b.start <= link.start && link.end <= b.end)
    // 글은 그대로 두고 근거만 바뀌어 다시 승인한 주장이면 지금 글이 곧 옛 판의 글이다
    return { link, block, whole: !!block && untouched(block.text, link, [past.get(refKey(link)), { ...claim, title: task.title }]) }
  })
}

const wants = (links: readonly ClaimLink[], now: ClaimRef) => new Set(links.filter((l) => same(l, now) && l.mark !== now.mark).map(refKey))

/** 다시 반영: 손대지 않은 문단은 새 판의 처음 꼴로 바꾸고, 그 밖의 글은 출처 링크의 지문만 새 판으로 바꾼다 */
export async function putAgain(ctx: NoteCtx, id: string, body: z.output<typeof N.PutAgainBody>): Promise<N.NotePut> {
  const { wb } = ctx
  const past = await pastClaims(wb, id, wants(claimLinks(mdNote(wb, body.file).body), { task: id, claim: body.claim.id, mark: body.claim.mark }))
  return checked(ctx, id, [body.claim], (task, [only]) => {
    const { claim, ref } = only!
    const { row } = mdNote(wb, body.file)
    return userWrite(ctx.io, ctx.store, { kind: 'note', rid: ctx.rid, file: row.file }, body.baseHash, task.agent, (text) => {
      const spots = staleSpots(text, ref, task, claim, past)
      if (!spots.length) throw new WorkbenchError(409, tl('이 노트에는 앞 판의 출처 링크가 없습니다.', 'This note has no source link to an earlier version.'))
      let next = text
      for (const { link, block, whole } of spots.reverse()) {
        if (whole && block) {
          const lead = block.text.length - block.text.trimStart().length
          next = next.slice(0, block.start + lead) + claimParagraph(task.title, claim, ref, currentLang()) + next.slice(block.start + block.text.trimEnd().length)
        } else next = next.slice(0, link.markAt) + ref.mark + next.slice(link.markAt + 64)
      }
      return next
    })
  })
}

// ── 읽기: 모두 노트 본문의 링크에서 계산한다 ────────────────────────

export function sectionsOfNote(wb: Workbench, file: string): N.NoteSections {
  const { body } = mdNote(wb, file)
  return { hash: hashOf(body), sections: noteSections(body), refs: claimLinks(body).map(({ task, claim, mark }) => ({ task, claim, mark })) }
}

/** 노트의 출처 링크마다 주장의 지금 상태. 노트 글도 차례도 바꾸지 않는다 */
export async function linkStatesOf(wb: Workbench, library: string | undefined, file: string): Promise<N.ClaimLinkStates> {
  const refs = [...new Map(claimLinks(noteBody(wb, file).body).map(({ task, claim, mark }) => [refKey({ task, claim, mark }), { task, claim, mark }])).values()]
  const links: N.ClaimLinkStates['links'] = []
  for (const id of new Set(refs.map((r) => r.task))) {
    const mine = refs.filter((r) => r.task === id)
    let claims: Claim[] = []
    let results: ReturnType<typeof compareMark>[] = []
    try {
      claims = readFormat2(wb, id).v2.claims.filter((c) => mine.some((r) => r.claim === c.id))
      const prints = await takePrints(planClaims(wb, id, claims, library))
      results = claims.flatMap((c, i) => { const p = prints[i]; return p ? [compareMark(wb, c, p)] : [] })
    } catch { /* 작업이 없거나 읽지 못하면 출처 확인 불가 */ }
    for (const r of mine) {
      const c = claims.find((x) => x.id === r.claim)
      const state = claimLinkState(c, r.mark, results.find((x) => x.id === r.claim)?.result)
      links.push({ ...r, state, ...(state === 'replaced' && c?.replacedBy && { by: c.replacedBy }) })
    }
  }
  return { links }
}

/** 한 작업의 주장이 든 노트들 (Markdown 노트만) */
export async function notesOfTask({ wb, rid, io, store }: NoteCtx, id: string): Promise<N.ClaimNotes> {
  const task = readFormat2(wb, id)
  const holding = noteBodies(wb, true).flatMap(({ row, body }) => { const links = row.format === 'md' ? claimLinks(body).filter((l) => l.task === id) : []; return links.length ? [{ row, body, links }] : [] })
  if (!holding.length) return { notes: [] }
  const reviews = new Map(listEdits(io, store, rid, true).reviews.map((r) => [r.key, new Set(r.sources?.map(refKey))]))
  const current = task.v2.claims.flatMap((claim) => (claim.verdict === 'approve' && claim.mark ? [{ claim, ref: { task: id, claim: claim.id, mark: markHash(claim.mark) } }] : []))
  const past = await pastClaims(wb, id, new Set(holding.flatMap((n) => current.flatMap((c) => [...wants(n.links, c.ref)]))))
  const notes: N.ClaimNotes['notes'] = []
  for (const { row, body, links } of holding) {
    const inReview = reviews.get(targetKey({ kind: 'note', rid, file: row.file }))
    for (const link of new Map(links.map((l) => [refKey(l), l])).values()) {
      const now = current.find((c) => c.claim.id === link.claim)
      const spots = now && link.mark !== now.ref.mark ? staleSpots(body, now.ref, task, now.claim, past).filter((s) => s.link.mark === link.mark) : []
      notes.push({ claim: link.claim, file: row.file, title: row.title || row.file, mark: link.mark, hash: hashOf(body), line: body.slice(0, link.start).split('\n').length, reviewing: !!inReview?.has(refKey(link)), ...(spots.length && { again: spots.every((s) => s.whole) ? 'paragraph' as const : 'link' as const }) })
    }
  }
  return { notes }
}
