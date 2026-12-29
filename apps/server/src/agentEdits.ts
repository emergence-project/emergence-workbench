// 에이전트 고침과 검토 (2026-10-08 사용자 결정, requirements "에이전트 고침 검토"):
// - 작업 중인 노트: 에이전트가 바로 고친다. 고치기 전 글을 기준판으로 앱 설정 폴더에 두고(연구 저장소·git에 쓰지 않음),
//   사용자가 기준판과 지금 글을 문단 단위로 비교해 바뀐 곳마다 승인 · 되돌리기 · 직접 고치기를 고른다.
// - 확인된 노트(개념노트 확인함, 노트 상태 해결)와 잠긴 노트: 파일을 바꾸지 않고 모두 제안으로 둔다 (명세 136 5. 그 전에는 첫 쓰기를 거절하고 시도를 남겼다).
// - 작은 실수의 고침은 agentSmallFix.ts가 먼저 쓴다. 원고는 고치지 않는다.
import type { BundleBody, DecideBody, EditAttempt, EditBundle, EditReviewRow, EditTarget } from '@rw/core/contract/agentEdits'
import { addTurn, bundlesOf, followUser,type EditSource, type EditTurn } from './agentEditBundles.js'
import fs from 'node:fs'
import path from 'node:path'
import { infoOf, noteFile, readConceptMd, writeConceptWithInfo } from './conceptNotes.js'
import { carryInfo, cleanInfo, holdInfo, planInfo, withInfoOf } from './agentEditsInfo.js'
import { changedFields, infoText, isInfo, parseInfo, splitInfo, type ConceptInfo, type InfoField } from '@rw/core/contract/conceptInfo'
import { hashOf, localDate, localTime, writeAtomic } from './fsutil.js'
import { guideNotNote } from './guideLocks.js'
import { t } from './i18n.js'
import { listNotes, type NoteRow } from './noteList.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'
import { canonicalNoteFile, claimLinks, conceptFileOf, conceptRecordTarget, CONCEPT_TEMPLATE, LIBRARY_RID, noteRecordTarget, refKey, sameNoteFile } from '@rw/core'
import { addsOnly, holdHumanEdits, replaces, talkOn, type Suggestion } from './agentSuggest.js'
import { addParts, inWrittenOrder, relocate, splitNewParts } from './agentSuggestParts.js'
import { assertUnlocked } from './docs.js'
export { splitBlocks, type Hunk, sectionAt, withSections, similarity, pairBlocks, withContext, diffBlocks, joinBlocks } from './agentEditsDiff.js'
import { validateSubjects } from './subjects.js'
import { fillBlank, infoSection, splitBlocks, type Hunk, withSections, withContext, diffBlocks, joinBlocks } from './agentEditsDiff.js'

// 응답 모양은 API 계약(@rw/core/contract/agentEdits)에 있다
export type { EditTarget, EditAttempt } from '@rw/core/contract/agentEdits'

// 기록의 꼴과 파일은 agentEditsStore.ts에 있다
import { AgentEditStore, type PendingEdit, type StoreData } from './agentEditsStore.js'
export { AgentEditStore, type PendingEdit } from './agentEditsStore.js'

/** 노트는 주제 폴더 사이를 옮겨도 같은 key (notes/<노트>/의 경로) */
export const targetKey = (t: EditTarget): string => (t.kind === 'concept' ? `concept:${t.id}` : `note:${t.rid}:${canonicalNoteFile(t.file)}`)

export interface TargetState {
  title: string
  /** 비교하는 글 (개념노트는 정보 조각과 본문, 노트는 파일 전체) */
  text: string
  /** 파일 hash (다른 쓰기와 같은 baseHash) */
  hash: string
  confirmed: boolean
  locked: boolean
}

export interface TargetIo {
  lib: string | undefined
  wbOf(rid: string): Workbench
  /** 요청 하나 안에서 읽은 노트 목록 (decide · decideBundle이 둔다, withRows). 노트 파일을 쓰면 그 프로젝트의 것을 비운다 */
  rows?: Map<string, NoteRow[]>
}

/**
 * fresh = false면 노트 목록을 캐시(noteList.ts, 파일의 변경 도장으로 확인)에서 읽는다: 읽기만 하는 목록에 쓴다. 본문은 늘 파일에서 읽는다.
 * 캐시의 줄로 읽지 못하면(방금 생기거나 옮긴 노트) 새로 읽는다. 쓰기 직전 확인은 늘 새로 읽는다.
 * 잠긴 노트는 423. locked = true면 읽어서 제안을 만들 수 있게 준다 (쓰기는 writeTarget이 막는다)
 */
export function readTarget(io: TargetIo, t0: EditTarget, fresh = true, locked = false): TargetState {
  if (t0.kind === 'concept') {
    const c = readConceptMd(io.lib, t0.id)
    // 잠금 판정은 두 노트가 하나 (명세 70 3번)
    if (!locked) assertUnlocked({ locked: c.meta.locked })
    return { locked: c.meta.locked === true, title: c.meta.title || t0.id, text: `${infoText(infoOf(c.meta))}\n\n${c.body}`, hash: c.hash, confirmed: c.checked === 'ok' }
  }
  if (!fresh) { try { return readNote(io, t0, false, locked) } catch { /* 아래에서 새로 읽는다 */ } }
  return readNote(io, t0, true, locked)
}

function readNote(io: TargetIo, t0: Extract<EditTarget, { kind: 'note' }>, fresh: boolean, locked: boolean): TargetState {
  const row = noteRow(io, t0, fresh)
  if (!locked) assertUnlocked(row)
  const wb = io.wbOf(t0.rid)
  const { content, hash } = readNoteFile(wb, row.file)
  return { title: row.title || row.file, text: content, hash, confirmed: row.status === 'solved', locked: row.locked === true }
}

// 연구노트 · 계산 노트 본문 파일 (file은 노트 목록이 준 저장소 기준 경로)
const noteAbs = (wb: Workbench, file: string) => path.join(wb.repo, file)
function readNoteFile(wb: Workbench, file: string): { content: string; hash: string } {
  const content = fs.readFileSync(noteAbs(wb, file), 'utf8')
  return { content, hash: hashOf(content) }
}

/** 고칠 파일의 절대 경로 (에이전트 저장 커밋) */
export function targetFile(io: TargetIo, t0: EditTarget): string {
  return t0.kind === 'concept' ? noteFile(io.lib, t0.id) : noteAbs(io.wbOf(t0.rid), noteRow(io, t0).file)
}

function noteRow(io: TargetIo, t0: Extract<EditTarget, { kind: 'note' }>, fresh = true) {
  let rows = fresh ? io.rows?.get(t0.rid) : listNotes(io.wbOf(t0.rid))
  if (!rows) { rows = listNotes(io.wbOf(t0.rid), true); io.rows?.set(t0.rid, rows) }
  // 주인 주제를 바꿔 옮겨 간 노트의 옛 경로도 같은 노트
  const row = rows.find((r) => r.file === t0.file) ?? rows.find((r) => sameNoteFile(r.file, t0.file))
  if (!row) throw new WorkbenchError(404, `${t(`노트가 아님: ${t0.file} (원고 · 노트가 아닌 파일은 고치지 않음)`, `Not a note: ${t0.file} (manuscripts and other files are not changed)`)}${guideNotNote(t0.file)}`)
  return row
}

/** 쓰고 새 hash를 돌려준다. baseHash가 지금 파일과 다르면 409 */
export function writeTarget(io: TargetIo, t0: EditTarget, text: string, baseHash: string): string {
  if (t0.kind === 'concept') {
    const { head, body } = splitInfo(text)
    const info = parseInfo(head)
    // 검토에서 직접 고친 글이 정보의 꼴이 아니면 쓰지 않는다
    if (!info) throw new WorkbenchError(400, t('정보의 꼴이 깨져 쓰지 않았습니다', 'Not written: the info block is malformed'))
    // 바뀐 칸만 다듬는다: 그대로인 칸은 파일의 값 그대로 넘겨, 사용자가 적은 긴 값 · 여러 줄 값 · 되풀이 값이 있어도 본문 쓰기가 막히거나 머리말이 다시 쓰이지 않는다
    const now = infoOf(readConceptMd(io.lib, t0.id).meta)
    const changed: Partial<ConceptInfo> = {}
    for (const f of changedFields(now, info)) changed[f] = info[f]
    return writeConceptWithInfo(io.lib, t0.id, { ...now, ...cleanInfo(changed, now) }, body, baseHash).hash
  }
  const row = noteRow(io, t0)
  assertUnlocked(row)
  const wb = io.wbOf(t0.rid)
  const conflict = (current: string) => new ConflictError(t('다른 곳에서 파일이 바뀌어 쓰지 않았음. 다시 읽어 주세요', 'Not written: the file was changed elsewhere. Read it again'), current)
  const current = readNoteFile(wb, row.file).hash
  if (current !== baseHash) throw conflict(current)
  writeAtomic(noteAbs(wb, row.file), text)
  io.rows?.delete(t0.rid)
  return hashOf(text)
}

// ── 에이전트 쓰기 ──────────────────────────────────────────────────

export interface WriteRequest {
  target: EditTarget
  baseHash: string
  /** 차례대로 적용하는 바꾸기. old는 지금 글에 꼭 한 번 있어야 한다. reason = 왜 바꾸었는지 한 줄 (바뀐 곳 아래에 보임) */
  /** small = 바로 고칠 작은 실수 (agentSmallFix.ts), hold = 작다고 했지만 한 문단이나 글자 한도를 넘어 제안으로 둘 것 */
  edits: { old: string; new: string; reason?: string | undefined; small?: boolean | undefined; hold?: boolean }[]
  /** 개념노트의 정보 (12/23): 보낸 칸만 그 목록으로 바꾼다. 사용자의 값을 지우거나 바꾸는 칸은 쓰지 않고 제안으로 둔다 */
  info?: Partial<ConceptInfo> | undefined
  infoReason?: string | undefined
  /** 사용자가 앱의 화면에서 시킨 쓰기 (바뀐 곳의 수정 요청): 확인된 노트에도 쓴다. 에이전트의 요청은 이 값을 넣지 못한다 */
  approved?: boolean
  agent?: string
  summary?: string
  /** 앱 안 에이전트 대화에서 온 쓰기면 그 대화 id: 생긴 제안과 검토 묶음에 적는다 */
  chat?: string
  /** 그 대화의 지금 차례를 연 사용자 글의 시각 (검토 묶음) */
  turn?: string | undefined
  /**
   * 사람이 마지막에 쓴 문단 (git blame, agentSuggest.ts). 주면 그 문단을 바꾸는 곳은 쓰지 않고 제안으로 둔다. 수정 검토가 기다리는 에이전트 문단은 빼고 본다 (pendingAgentBlocks).
   * null = 주인을 모름(git 밖 · 이력을 읽지 못함): 모든 문단을 사람 것으로 보되, 수정 검토가 아직 기다리는 에이전트 문단만 뺀다 (unknownOwnerBlocks).
   * 주지 않으면 가리지 않고 바로 쓴다
   */
  mine?: Set<string> | null
  /** 의견을 받아 이 대화가 다시 쓰는 제안: 다른 대화가 만든 것이어도 갈음한다 (개념노트의 새 글은 이름이 바뀌어 와도) */
  revising?: string[]
}

export interface WriteResult { ok: true; hash: string; changes: number; suggested?: number; replaced?: number }

export function applyEdits(text: string, edits: WriteRequest['edits']): string {
  let out = text
  edits.forEach((e, k) => {
    if (typeof e?.old !== 'string' || typeof e?.new !== 'string') throw new WorkbenchError(400, t(`edits[${k}]: old와 new가 필요함`, `edits[${k}]: old and new are required`))
    if (!e.old) {
      // 빈 old는 처음부터 본문이 빈 노트를 채울 때만 (한 번 채우면 본문이 있으므로 둘째는 거절된다)
      const filled = e.new.trim() && fillBlank(text, e.new) !== null ? fillBlank(out, e.new) : null
      if (filled === null) throw new WorkbenchError(400, t(`edits[${k}]: 빈 old는 본문이 빈 노트에 글을 넣을 때 하나만 쓸 수 있음. 본문이 있으면 바꿀 글을 old에 적으세요`, `edits[${k}]: an empty old is allowed only once, to put text into a note whose body is empty. Otherwise put the text to replace in old`))
      out = filled
      return
    }
    const at = out.indexOf(e.old)
    if (at < 0) throw new WorkbenchError(400, t(`edits[${k}]: 바꿀 글이 지금 글에 없음`, `edits[${k}]: old text is not in the current text`))
    if (out.indexOf(e.old, at + 1) >= 0) throw new WorkbenchError(400, t(`edits[${k}]: 바꿀 글이 여러 곳에 있음. 앞뒤 글을 더 넣어 한 곳만 가리키세요`, `edits[${k}]: old text appears more than once. Include more surrounding text`))
    out = out.slice(0, at) + e.new + out.slice(at + e.old.length)
  })
  return out
}

/** 이 노트를 고친 에이전트들 (예전 기록의 agent 하나도 읽는다) */
export const agentsOf = (p: PendingEdit): string[] => p.agents ?? (p.agent ? [p.agent] : [])

/**
 * 주인을 모르는 글의 사람 문단 (12/1 「주인을 모르면 제안으로」): git 이력이 없으면 누가 썼는지 알 수 없으므로 모든 문단을 사람 것으로 본다(안전한 쪽).
 * git 없이도 에이전트 것임을 아는 문단 하나만 뺀다: 수정 검토 기록(기준판 → 지금 글)에서 에이전트가 쓴 뒤 사용자가 아직 승인하지도 다시 고치지도 않은 문단.
 * 승인한 문단은 기준판에 들어가 사람 것이 되고, 사용자가 다시 고친 문단(yours)도 사람 것이다
 */
export function unknownOwnerBlocks(text: string, p?: Pick<PendingEdit, 'base' | 'after' | 'yours' | 'small'>): Set<string> {
  const agent = pendingAgentBlocks(text, p)
  return new Set(splitBlocks(text).map((b) => b.trim()).filter((b) => b && !isInfo(b) && !agent.has(b))) // 정보 조각의 주인은 칸마다 본다 (planInfo)
}

/**
 * 수정 검토 기록으로 에이전트 것임을 아는 문단 (12/1): 기준판 → 지금 글에서 에이전트가 쓴 뒤 사용자가 아직 승인하지도 다시 고치지도 않은 문단.
 * git 밖(unknownOwnerBlocks)에서도, git 안에서 커밋하지 않은 고침이 있어 에이전트 글도 사람 줄로 보일 때(git blame은 커밋하지 않은 줄을 사람 것으로 본다)도 쓴다.
 * 안전한 쪽으로: 기록에 에이전트가 마지막에 쓴 글(after)이 없으면(옛 기록) 사용자의 고침과 가를 수 없어 비우고, 같은 글이 그 밖에도 있으면 넣지 않는다
 */
export function pendingAgentBlocks(text: string, p?: Pick<PendingEdit, 'base' | 'after' | 'yours' | 'small'>): Set<string> {
  const agent = new Set<string>()
  if (!p || p.after === undefined) return agent
  const cur = splitBlocks(text)
  const yours = new Set([...(p.yours ?? []), ...(p.small ?? [])])
  const inHunk = new Set<number>()
  for (const h of diffBlocks(splitBlocks(p.base), cur)) for (let k = h.c0; k < h.c1; k++) if (!yours.has(cur[k]!.trim())) inHunk.add(k)
  const elsewhere = new Set(cur.filter((_, k) => !inHunk.has(k)).map((b) => b.trim()))
  for (const k of inHunk) { const b = cur[k]!.trim(); if (b && !elsewhere.has(b)) agent.add(b) }
  return agent
}

/** 보낸 정보 칸을 다듬는다. 받을 수 없는 값이면 400: 작은 고침(agentSmallFix.ts)도 쓰기 전에 부른다. 그것만 쓰고 거절하지 않게 */
export function wantedInfo(io: TargetIo, head: string, info: WriteRequest['info']): Partial<ConceptInfo> | undefined {
  if (!info) return undefined
  const now = parseInfo(head)
  if (!now) throw new WorkbenchError(400, t('정보는 개념노트에서만 고칩니다', 'Info can be changed only on a concept note'))
  const wanted = cleanInfo(info, now)
  if (wanted.subjects && changedFields(now, { ...now, subjects: wanted.subjects }).length) validateSubjects(io.lib, wanted.subjects)
  return wanted
}

export function agentWrite(io: TargetIo, store: AgentEditStore, req: WriteRequest): WriteResult {
  const key = targetKey(req.target)
  const st = readTarget(io, req.target, true, !req.approved)
  if (st.hash !== req.baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 쓰지 않았음. 다시 읽어 주세요', 'Not written: the file was changed elsewhere. Read it again'), st.hash)
  if (!Array.isArray(req.edits) || !(req.edits.length || req.info)) throw new WorkbenchError(400, t('edits가 필요함', 'edits are required'))
  const { head, body } = splitInfo(st.text)
  const wanted = wantedInfo(io, head, req.info)
  // 바꾸기는 본문에서만 찾는다: 정보 조각은 파일에 없는 글이다
  const nextBody = applyEdits(body, req.edits)
  const now = new Date().toISOString()
  /** 확인한 노트 · 잠긴 노트: 모두 제안으로 (명세 136 5) */
  const settled = (st.confirmed || st.locked) && !req.approved
  const before = syncPending(store, key, st.text)
  const infoReason = req.infoReason?.replace(/\s+/g, ' ').trim().slice(0, 300)
  const plan = wanted && (settled ? holdInfo(head, wanted) : planInfo(head, wanted, before))
  let next = (plan ? `${infoText(plan.write)}\n\n` : head) + nextBody
  // 제안은 쓰기가 성공한 뒤에 적는다 (keepSuggestions): 쓰기가 409 · 400 · 423으로 실패한 요청의 제안이 사용자 카드로 남지 않게
  const suggest: ((d: StoreData) => void)[] = []
  /** 갈음한 새 문단의 제안 수: 에이전트에게 알려, 둘 다 필요하면 합쳐 다시 보내게 한다 */
  let replaced = 0
  if (plan?.held.length) suggest.push((d) => {
    // 칸마다 제안 하나. 같은 칸에 다시 온 제안은 앞의 것을 갈음하되 id는 그대로 둔다
    const at = infoText(plan.write)
    for (const [k, h] of plan.held.entries()) {
      const same = (x: Suggestion) => { const a = parseInfo(x.before), b = parseInfo(x.after); return x.key === key && !!a && !!b && changedFields(a, b).includes(h.field) }
      const was = (d.suggestions ?? []).find(same)
      d.suggestions = [...(d.suggestions ?? []).filter((x) => !same(x)),
        { id: was?.id ?? `${Date.now().toString(36)}-i${k}`, key, target: req.target, title: st.title, before: at, after: infoText({ ...plan.write, [h.field]: h.values }), section: infoSection(), ...(infoReason && { reason: infoReason }), ...(req.agent && { by: req.agent }), at: now, ...(req.chat && { chat: req.chat }), ...talkOn(was, { reason: infoReason, by: req.agent, chat: req.chat, at: now }) }]
    }
  })
  // 개념노트의 새 글은 확인하지 않은 노트에서도 쓰지 않고, 읽는 단위(성질 하나)마다 제안으로 둔다 (12/28 사용자 결정, agentSuggestParts.ts)
  const fresh = req.target.kind === 'concept' && !req.approved ? splitNewParts(st.text, next) : undefined
  if (fresh?.parts.length) {
    next = fresh.applied
    const made = fresh.parts.map((p, k): Suggestion => {
      const text = p.after.slice(p.add.side === 'after' ? p.before.length : 0).trim()
      const reason = req.edits.find((e) => e.reason?.trim() && (e.new.includes(text) || (e.new.trim() && text.includes(e.new.trim()))))?.reason?.replace(/\s+/g, ' ').trim().slice(0, 300)
      return { id: `${Date.now().toString(36)}-n${k}-${hashOf(text).slice(0, 6)}`, key, target: req.target, title: st.title, ...p, add: { ...p.add, seq: k }, ...(reason && { reason }), ...(req.agent && { by: req.agent }), at: now, ...(req.chat && { chat: req.chat }) }
    })
    suggest.push((d) => {
      const r = addParts(relocate(d.suggestions ?? [], key, st.text), made, req.revising ?? [], (was, s) => talkOn(was, { reason: s.reason, by: s.by, chat: s.chat, at: now }))
      d.suggestions = r.all
      replaced += r.replaced
    })
  }
  // git이 사람 것으로 본 문단에서도 수정 검토가 기다리는 에이전트 문단은 뺀다: 커밋하지 않은 고침이 있는 파일에서 에이전트가 자기 글을 다시 고치는 것까지 제안이 되지 않게 (12/1)
  const agentOwn = req.mine ? pendingAgentBlocks(st.text, before) : undefined
  const mine = req.mine === null ? unknownOwnerBlocks(st.text, before) : req.mine && agentOwn?.size ? new Set([...req.mine].filter((b) => !agentOwn.has(b))) : req.mine
  const forced = req.edits.some((e) => e.hold) ? heldBlocks(body, req.edits) : new Set<string>()
  for (const b of fresh?.mixed ?? []) forced?.add(b)
  /** 견줄 앞의 글. 공백뿐인 본문은 빈 본문으로 본다: 빈 조각을 지운 곳이 검토에 따로 나오지 않게 */
  const from = body.trim() ? st.text : head
  const hold = settled || forced === null ? holdHumanEdits(st.text, next, null)
    : mine?.size || forced.size ? holdHumanEdits(from, next, new Set([...(mine ?? []), ...forced])) : null
  if (hold?.held.length) {
    next = hold.applied
    // 카드의 이유: 바꾸기 전 글과 바꾼 글이 모두 맞는 고침, 없으면(앞 고침이 만든 글을 다시 고침) 바꾼 글만 맞는 고침. 빈 글(지움)은 어느 글에나 들어 있으므로 바꾼 글만으로는 견주지 않는다
    const near = (a: string, b: string) => a.includes(b.trim()) || b.includes(a)
    const reasonOf = (h: { before: string; after: string }) => {
      const given = req.edits.filter((e) => e.reason?.trim())
      const e = given.find((x) => near(h.before, x.old) && near(h.after, x.new)) ?? given.find((x) => h.after && x.new.trim() && near(h.after, x.new))
      return e?.reason?.replace(/\s+/g, ' ').trim().slice(0, 300)
    }
    suggest.push((d) => {
      // 같은 문단에 다시 온 제안은 앞의 것을 갈음하되 id는 그대로 둔다 (12/1: 의견을 받은 대화가 같은 도구로 다시 써도 같은 카드가 새 글로 바뀐다)
      // 새 문단만 넣는 제안은 다른 대화의 제안과 서로 갈음하지 않는다 (12/27 사용자 결정, replaces)
      // 이 대화가 댓글을 받아 다시 쓰는 제안은 다른 대화가 만들었어도 갈음한다 (12/28: 옛 제안과 새 제안이 함께 남아, 둘 다 승인하면 같은 글이 두 번 들어갔다)
      const revised = (d.suggestions ?? []).filter((x) => x.key === key && !x.add && !!req.revising?.includes(x.id))
      const same = (x: Suggestion) => x.key === key && !x.add && hold.held.some((h) => {
        const asked = revised.filter((r) => r.before === h.before)
        // 다시 쓰는 제안이 있으면 그것만 갈음한다: 같은 자리에 넣자고 한 다른 새 문단은 남는다
        return asked.includes(x) || (!(asked.length && addsOnly(x)) && replaces({ ...h, chat: req.chat }, x))
      })
      const was = (d.suggestions ?? []).filter(same), kept = (d.suggestions ?? []).filter((x) => !same(x))
      replaced += was.filter((x) => addsOnly(x) && !hold.held.some((h) => h.before === x.before && h.after === x.after)).length
      // 같은 순간에 온 두 대화의 제안이 같은 id를 받지 않게 한다: 승인 · 거절은 id로 한다
      const stamp = Date.now().toString(36), used = new Set(kept.map((x) => x.id))
      const newId = (k: number) => { let id = `${stamp}-${k}`; for (let n = 1; used.has(id); n++) id = `${stamp}-${k}-${n}`; return id }
      d.suggestions = [...kept,
        ...hold.held.map((h, k) => { const reason = reasonOf(h), old = was.find((x) => x.before === h.before); return { ...talkOn(old, { reason, by: req.agent, chat: req.chat, at: now }), id: old?.id ?? newId(k), key, target: req.target, title: st.title, before: h.before, after: h.after, ...(h.section && { section: h.section }), ...(reason && { reason }), ...(req.agent && { by: req.agent }), at: now, ...(req.chat && { chat: req.chat }) } })]
    })
  }
  const heldCount = (hold?.held.length ?? 0) + (plan?.held.length ?? 0) + (fresh?.parts.length ?? 0)
  const suggested = () => ({ ...(heldCount && { suggested: heldCount }), ...(replaced && { replaced }) })
  const keepSuggestions = () => { if (suggest.length) store.update((d) => { for (const add of suggest) add(d) }) }
  if (next === st.text) { keepSuggestions(); return { ok: true, hash: st.hash, changes: before ? diffBlocks(splitBlocks(before.base), splitBlocks(st.text)).length : 0, ...suggested() } }
  const hash = writeTarget(io, req.target, next, st.hash)
  keepSuggestions()
  const reasons = req.edits.filter((e) => typeof e.reason === 'string' && e.reason.trim() && e.new.trim())
    .map((e) => ({ text: e.new.trim(), reason: e.reason!.replace(/\s+/g, ' ').trim().slice(0, 300), ...(req.agent && { by: req.agent }), at: now }))
  if (plan && infoReason && infoText(plan.write) !== head.trim()) reasons.push({ text: infoText(plan.write), reason: infoReason, ...(req.agent && { by: req.agent }), at: now })
  const changes = keepForReview(store, { key, target: req.target, title: st.title, before: from, after: next, now, agent: req.agent, summary: req.summary, reasons, source: { chat: req.chat, turn: req.turn } })
  return { ok: true, hash, changes, ...suggested() }
}

/** 작다고 했지만 한 문단이나 글자 한도를 넘은 고침이 건드린 문단과 새로 넣은 문단. 자리를 가릴 수 없으면 null: 이 쓰기를 모두 제안으로 */
function heldBlocks(body: string, edits: WriteRequest['edits']): Set<string> | null {
  const out = new Set<string>()
  for (const e of edits) {
    if (!e.hold || !e.old) continue // 빈 본문을 채우는 글(빈 old)은 건드리는 문단이 없다
    let next: string
    try { next = applyEdits(body, [e]) } catch { return null }
    for (const h of diffBlocks(splitBlocks(body), splitBlocks(next))) out.add(h.base || h.current)
  }
  return out
}

/**
 * 에이전트가 만든 새 개념노트 (concept_new, 12/25 피드백 「MCP concept_edit」): 틀의 절을 뺀 글(정보와 제목 줄)을 기준판으로 두어,
 * 수정 검토에 에이전트가 더한 틀의 절과 그 까닭(「새 개념노트를 만들었습니다」)이 보인다. 되돌리면 제목 줄만 남고 파일은 그대로다.
 * 그 뒤 concept_edit로 채운 본문은 같은 검토에 이어 붙는다. 남은 바뀐 곳의 수를 돌려준다
 */
export function keepCreatedConcept(io: TargetIo, store: AgentEditStore, id: string, w: { agent?: string | undefined; chat?: string | undefined; turn?: string | undefined }): number {
  const target: EditTarget = { kind: 'concept', id }
  const st = readTarget(io, target)
  const before = st.text.endsWith(CONCEPT_TEMPLATE) ? st.text.slice(0, st.text.length - CONCEPT_TEMPLATE.length).trimEnd() : st.text
  const summary = t('에이전트가 새 개념노트를 빈 틀로 만들었습니다', 'The agent created this concept note from the empty template')
  return keepForReview(store, { key: targetKey(target), target, title: st.title, before, after: st.text, now: new Date().toISOString(), agent: w.agent, summary, source: { chat: w.chat, turn: w.turn } })
}

/** 쓴 글을 수정 검토에 올린다: 처음이면 쓰기 전 글이 기준판이 된다. 남은 바뀐 곳의 수를 돌려준다 (0이면 검토를 닫는다) */
export function keepForReview(store: AgentEditStore, w: { /** 바로 고친 작은 실수가 든 사용자의 문단 */ small?: string[]; key: string; target: EditTarget; title: string; before: string; after: string; now: string; agent?: string | undefined; summary?: string | undefined; reasons?: NonNullable<PendingEdit['reasons']>; source?: EditSource }): number {
  const { key, title, now, agent, summary, reasons = [] } = w
  const turn = { ...w.source, before: w.before, after: w.after, at: now, note: summary }
  let changes = 0
  store.update((d) => {
    let p = d.pending.find((x) => x.key === key)
    if (p) {
      p.updated = now
      p.title = title
      p.after = w.after
      if (agent) { const had = agentsOf(p); if (!had.includes(agent)) p.agents = [...had, agent] }
      if (summary) p.notes = [...p.notes, summary].slice(-20)
      if (reasons.length) p.reasons = [...(p.reasons ?? []), ...reasons].slice(-50)
      p.turns = addTurn(p.turns, turn)
    } else {
      p = { key, target: w.target, title, base: w.before, after: w.after, since: now, updated: now, ...(agent && { agents: [agent] }), notes: summary ? [summary] : [], ...(reasons.length && { reasons }), turns: addTurn(undefined, turn), tracked: true }
      d.pending.push(p)
    }
    if (w.small?.length) p.small = [...new Set([...(p.small ?? []), ...w.small])]
    changes = diffBlocks(splitBlocks(p.base), splitBlocks(w.after)).length
    if (!changes) d.pending = d.pending.filter((x) => x.key !== key)
  })
  return changes
}

/**
 * 사용자가 누른 「노트에 반영」의 쓰기 (명세 109): 사용자의 동작이 곧 허락이라 확인된 노트에도 쓰고 제안으로 돌리지 않는다. 쓴 문단은 수정 검토에 걸린다.
 * agent = 그 글(주장)을 쓴 에이전트. change가 던지면 아무것도 쓰지 않는다
 */
export function userWrite(io: TargetIo, store: AgentEditStore, target: EditTarget, baseHash: string, agent: string | undefined, change: (text: string) => string): { hash: string; key: string } {
  const key = targetKey(target)
  const st = readTarget(io, target)
  if (st.hash !== baseHash) throw new ConflictError(t('그사이 노트가 바뀌어 쓰지 않았습니다. 다시 보고 눌러 주세요', 'Not written: the note changed in the meantime. Look again and retry'), st.hash)
  const next = change(st.text)
  if (next === st.text) return { hash: st.hash, key }
  syncPending(store, key, st.text)
  const hash = writeTarget(io, target, next, st.hash)
  keepForReview(store, { key, target, title: st.title, before: st.text, after: next, now: new Date().toISOString(), agent })
  return { hash, key }
}

// ── 사용자가 그 뒤에 고친 것 ────────────────────────────────────────

/**
 * 에이전트가 쓴 뒤 사용자가 앱 편집기 등에서 고친 것을 기준판에 옮긴다. 그래야 사용자의 고침이 에이전트 고침으로 보이지 않고,
 * 되돌리기가 사용자의 글을 지우지 않는다. 에이전트가 고친 문단을 사용자가 다시 고쳤으면 기준판으로 옮기지 못하므로(어느 쪽 글인지 섞임)
 * 그 조각을 yours로 남겨 되돌리기를 막는다. 바뀐 것이 없으면 null
 */
export function carryUserEdits(p: Pick<PendingEdit, 'base' | 'after' | 'yours' | 'yoursInfo'>, current: string): { base: string; yours: string[]; yoursInfo?: InfoField[] } | null {
  if (p.after === undefined || p.after === current) return null
  // 정보 조각은 칸마다 옮긴다: 사용자가 한 칸을 고쳐도 에이전트가 고친 다른 칸은 그대로 되돌릴 수 있게
  if (isInfo(p.base) && isInfo(p.after) && isInfo(current)) {
    const [b, a, c] = [splitInfo(p.base), splitInfo(p.after), splitInfo(current)]
    const head = carryInfo(b.head, a.head, c.head, p.yoursInfo)
    const rest = carryUserEdits({ base: b.body, after: a.body, yours: p.yours }, c.body) ?? { base: b.body, yours: p.yours ?? [] }
    return { base: `${head.base}\n\n${rest.base}`, yours: [...new Set([...rest.yours, ...(head.broken ? [c.head.trim()] : [])])], yoursInfo: head.fields }
  }
  const base = splitBlocks(p.base), after = splitBlocks(p.after), cur = splitBlocks(current)
  const agent = diffBlocks(base, after)
  const touches = (u: Hunk, a: Hunk) => Math.max(u.b0, a.c0) < Math.min(u.b1, a.c1)
    || (u.b0 === u.b1 && a.c0 <= u.b0 && u.b0 <= a.c1) || (a.c0 === a.c1 && u.b0 <= a.c0 && a.c0 <= u.b1)
  const next = [...base]
  const yours = new Set(p.yours ?? [])
  // 뒤에서부터 바꿔 앞쪽 자리가 밀리지 않게 한다
  for (const u of diffBlocks(after, cur).reverse()) {
    if (agent.some((a) => touches(u, a))) { for (const b of cur.slice(u.c0, u.c1)) if (b.trim()) yours.add(b.trim()); continue }
    // 에이전트 고침 앞에 있는 것만큼 자리를 옮긴다 (그 고침들이 늘이거나 줄인 조각 수)
    const shift = agent.filter((a) => a.c1 <= u.b0).reduce((n, a) => n + (a.c1 - a.c0) - (a.b1 - a.b0), 0)
    next.splice(u.b0 - shift, u.b1 - u.b0, ...cur.slice(u.c0, u.c1))
  }
  return { base: joinBlocks(next), yours: [...yours] }
}

/** 지금 글에 맞춰 기준판을 옮기고 그 기록을 돌려준다 */
export function syncPending(store: AgentEditStore, key: string, current: string): PendingEdit | undefined {
  const found = store.pending(key)
  if (!found) return undefined
  const p = withInfoOf(found, current)
  if (p !== found) store.update((d) => { const x = d.pending.find((y) => y.key === key); if (x) Object.assign(x, { base: p.base, after: p.after }) })
  const carried = carryUserEdits(p, current)
  if (!carried) return p
  const { turns } = followed(p, current)
  store.update((d) => { const x = d.pending.find((y) => y.key === key); if (x) { x.base = carried.base; x.after = current; x.yours = carried.yours; if (carried.yoursInfo?.length) x.yoursInfo = carried.yoursInfo; else delete x.yoursInfo; if (turns) x.turns = turns } })
  return store.pending(key)
}

/** 정보 조각이 든 바뀐 곳 */
const infoHunk = (h: Hunk, base: string[], cur: string[]): boolean => [...base.slice(h.b0, h.b1), ...cur.slice(h.c0, h.c1)].some((b) => isInfo(b))

/** 사용자가 다시 고친 글이 든 곳: 그 문단(yours)이 있거나, 정보 조각인데 사용자가 다시 고친 칸(yoursInfo)이 남아 있다. 되돌리지 않는다 */
function hasYours(p: Pick<PendingEdit, 'yours' | 'yoursInfo'>, h: Hunk, base: string[], cur: string[]): boolean {
  const yours = new Set(p.yours ?? [])
  return cur.slice(h.c0, h.c1).some((b) => yours.has(b.trim())) || (!!p.yoursInfo?.length && infoHunk(h, base, cur))
}

/** 사용자가 그 뒤에 고친 문단을 제 차례에 이어 적은 기록 (묶음을 나눌 때 쓴다). 저장하지 않는다 */
const followed = (p: PendingEdit, current: string): PendingEdit =>
  (p.turns && p.after !== undefined ? { ...p, turns: followUser(p.turns, p.after, current) } : p)

// ── 사용자 검토 ────────────────────────────────────────────────────

export interface ReviewView {
  key: string
  target: EditTarget
  title: string
  hash: string
  since: string
  updated: string
  agents: string[]
  notes: string[]
  hunks: Hunk[]
  bundles: EditBundle[]
  record?: RecordPlace
}

/** 노트의 기록이 있는 곳: rid의 comments/<target>.md. 개념노트면 rid는 LIBRARY_RID */
export interface RecordPlace { rid: string; target: string; title: string; source: string }

/** 검토 화면: 기준판과 지금 글의 다른 곳. 다른 곳이 없으면(바깥에서 되돌림 등) 검토를 닫고 null */
export function reviewOf(io: TargetIo, store: AgentEditStore, key: string): ReviewView | null {
  const found = store.pending(key)
  if (!found) return null
  let st: TargetState
  try { st = readTarget(io, found.target) } catch (e) {
    // 노트가 없어졌으면 검토도 닫는다
    // 잠근 개념노트(423)는 사용자가 지금 글로 고정한 것이니 검토를 닫는다(남기면 영원히 대기로 보인다)
    if (e instanceof WorkbenchError && (e.status === 404 || e.status === 423)) { store.update((d) => { d.pending = d.pending.filter((x) => x.key !== key) }); return null }
    throw e
  }
  const p = syncPending(store, key, st.text)!
  const [baseBlocks, curBlocks] = [splitBlocks(p.base), splitBlocks(st.text)]
  const hunks = diffBlocks(baseBlocks, curBlocks)
  if (!hunks.length) { store.update((d) => { d.pending = d.pending.filter((x) => x.key !== key) }); return null }
  const record = recordOf(io, p.target, st.title)
  return { key, target: p.target, title: st.title, hash: st.hash, since: p.since, updated: p.updated, agents: agentsOf(p), notes: p.notes, hunks: withReasons(withContext(withSections(hunks, baseBlocks, curBlocks), curBlocks), p.reasons), bundles: bundlesOf(p, hunks), ...(record && { record }) }
}

/** 바뀐 곳마다 그 글을 쓸 때 남긴 이유 (바꾼 글이 그 바뀐 곳에 들었거나, 여러 문단을 바꾼 글에 그 바뀐 곳이 든 것 가운데 가장 최근) */
export function withReasons(hunks: Hunk[], reasons: PendingEdit['reasons']): Hunk[] {
  if (!reasons?.length) return hunks
  return hunks.map((h) => {
    const cur = h.current.trim()
    const r = cur ? [...reasons].reverse().find((x) => x.text && isInfo(x.text) === isInfo(cur) && (isInfo(cur) || cur.includes(x.text) || x.text.includes(cur))) : undefined
    return r ? { ...h, reason: { reason: r.reason, ...(r.by && { by: r.by }), at: r.at } } : h
  })
}

/** 바뀐 곳과 제안에 붙는 기록 자리: 개념노트는 라이브러리의 concept-<id>, 노트는 그 프로젝트의 노트 기록. 기록을 붙이지 않는 노트(main.tex 등)는 없음 */
export function recordOf(io: TargetIo, t0: EditTarget, title: string): RecordPlace | undefined {
  if (t0.kind === 'concept') return { rid: LIBRARY_RID, target: conceptRecordTarget(t0.id), title: `개념노트 ${title}`, source: conceptFileOf(t0.id) }
  let row: ReturnType<typeof noteRow>
  try { row = noteRow(io, t0) } catch { return undefined }
  const target = noteRecordTarget(row)
  if (!target) return undefined
  return { rid: t0.rid, target, title: `노트 ${row.title}`, source: row.file }
}

export type DecideRequest = DecideBody

/** 요청 하나 안에서 노트 목록을 쓰기 전에 한 번, 쓴 뒤에 한 번만 읽게 한다 (예전에는 정하기 한 번에 모든 노트 파일을 다섯 번 읽었다) */
const withRows = (io: TargetIo): TargetIo => ({ lib: io.lib, wbOf: (rid) => io.wbOf(rid), rows: io.rows ?? new Map() })

/**
 * 바뀐 곳 하나를 정한다. 승인: 기준판에 지금 글을 받아들인다(파일은 그대로). 되돌리기: 파일의 그 부분을 기준판 글로 되돌린다.
 * 직접 고치기: 파일의 그 부분을 사용자가 쓴 글로 바꾸고 그 글을 승인한다. hash가 지금 파일과 다르면 409.
 */
export function decide(io0: TargetIo, store: AgentEditStore, req: DecideRequest): ReviewView | null {
  const io = withRows(io0)
  const found = store.pending(req.key)
  if (!found) throw new WorkbenchError(404, t('검토할 고침이 없음', 'Nothing to review'))
  const st = readTarget(io, found.target)
  if (st.hash !== req.hash) throw new ConflictError(t('그사이 노트가 바뀌었습니다. 다시 열어 주세요', 'The note changed in the meantime. Open it again'), st.hash)
  const p = syncPending(store, req.key, st.text)!
  const base = splitBlocks(p.base), cur = splitBlocks(st.text)
  const h = diffBlocks(base, cur).find((x) => x.id === req.hunk)
  if (!h) throw new WorkbenchError(409, t('그 바뀐 곳이 더는 없습니다. 다시 열어 주세요', 'That change is no longer there. Open it again'))
  let nextBase = p.base
  let written = st.text
  if (req.action === 'accept') nextBase = joinBlocks([...base.slice(0, h.b0), ...cur.slice(h.c0, h.c1), ...base.slice(h.b1)])
  else if (req.action === 'revert') {
    if (hasYours(p, h, base, cur)) throw new WorkbenchError(409, t('에이전트가 고친 뒤 직접 고친 글이 섞여 있어 되돌리지 않았습니다. 직접 고치기로 정해 주세요', 'Not reverted: this part also has your own edits made after the agent. Use Edit instead'))
    written = joinBlocks([...cur.slice(0, h.c0), ...base.slice(h.b0, h.b1), ...cur.slice(h.c1)])
    writeTarget(io, p.target, written, st.hash)
    logRevert(io, p, h)
  } else if (req.action === 'edit') {
    if (typeof req.text !== 'string') throw new WorkbenchError(400, t('text가 필요함', 'text is required'))
    // 고친 글이 뒤 문단과 붙지 않게 끝에 빈 줄 (마지막 조각이면 joinBlocks가 그대로 둔다)
    const rep = req.text.trim() ? splitBlocks(req.text.replace(/\s*$/, h.c1 < cur.length ? '\n\n' : '\n')) : []
    written = joinBlocks([...cur.slice(0, h.c0), ...rep, ...cur.slice(h.c1)])
    writeTarget(io, p.target, written, st.hash)
    nextBase = joinBlocks([...base.slice(0, h.b0), ...rep, ...base.slice(h.b1)])
  } else throw new WorkbenchError(400, t('action은 accept · revert · edit', 'action must be accept, revert or edit'))
  // 정보 조각을 승인하거나 직접 고쳐 정하면 사용자가 그 값을 받아들인 것이라 칸의 보호를 푼다
  const settled = req.action !== 'revert' && infoHunk(h, base, cur)
  store.update((d) => { const x = d.pending.find((y) => y.key === req.key); if (x) { x.base = nextBase; x.after = written; if (settled) delete x.yoursInfo } })
  return reviewOf(io, store, req.key)
}

/** 되돌림을 노트의 일지에 한 줄로 (개념노트는 일지가 없다). 여러 곳이면 첫 곳의 글과 수 */
function logRevert(io: TargetIo, p: PendingEdit, h: Hunk, count = 1): void {
  if (p.target.kind !== 'note') return
  try {
    const wb = io.wbOf(p.target.rid)
    const row = noteRow(io, p.target)
    const now = new Date()
    const excerpt = Array.from(h.current.replace(/\s+/g, ' ').trim()).slice(0, 60).join('')
    wb.appendJournal({ date: localDate(now), time: localTime(now), kind: 'status', target: row.file, text: `에이전트 고침 되돌림 · ${agentsOf(p).join(', ') || '—'} · "${excerpt}…"${count > 1 ? ` 등 ${count}곳` : ''}` })
  } catch (e) { console.error('[agent-edits] 되돌림 일지 기록 실패', e) }
}

/**
 * 묶음 하나를 한 번에 정한다 (12/23). 승인: 그 묶음의 곳을 모두 기준판에 받아들인다(파일은 그대로). 되돌리기: 그 묶음의 곳만 기준판 글로 한 번에 쓴다.
 * 사용자가 다시 고친 곳은 되돌리지 않고 남기며, 그 수를 kept로 돌려준다. hash가 지금 파일과 다르면 409
 */
export function decideBundle(io0: TargetIo, store: AgentEditStore, req: BundleBody): { review: ReviewView | null; kept: number } {
  const io = withRows(io0)
  const found = store.pending(req.key)
  if (!found) throw new WorkbenchError(404, t('검토할 고침이 없음', 'Nothing to review'))
  const st = readTarget(io, found.target)
  if (st.hash !== req.hash) throw new ConflictError(t('그사이 노트가 바뀌었습니다. 다시 열어 주세요', 'The note changed in the meantime. Open it again'), st.hash)
  const p = syncPending(store, req.key, st.text)!
  const base = splitBlocks(p.base), cur = splitBlocks(st.text)
  const all = diffBlocks(base, cur)
  const ids = new Set(bundlesOf(p, all).find((b) => b.id === req.bundle)?.hunks)
  const mine = all.filter((h) => ids.has(h.id))
  if (!mine.length) throw new WorkbenchError(409, t('그 묶음이 더는 없습니다. 다시 열어 주세요', 'That group is no longer there. Open it again'))
  let kept = 0
  if (req.action === 'accept') {
    // 뒤에서부터 바꿔 앞쪽 자리가 밀리지 않게 한다
    const next = [...base]
    for (const h of [...mine].reverse()) next.splice(h.b0, h.b1 - h.b0, ...cur.slice(h.c0, h.c1))
    const settled = mine.some((h) => infoHunk(h, base, cur))
    store.update((d) => { const x = d.pending.find((y) => y.key === req.key); if (x) { x.base = joinBlocks(next); x.after = st.text; if (settled) delete x.yoursInfo } })
  } else {
    const back = mine.filter((h) => !hasYours(p, h, base, cur))
    kept = mine.length - back.length
    if (back.length) {
      const next = [...cur]
      for (const h of [...back].reverse()) next.splice(h.c0, h.c1 - h.c0, ...base.slice(h.b0, h.b1))
      const written = joinBlocks(next)
      writeTarget(io, p.target, written, st.hash)
      store.update((d) => { const x = d.pending.find((y) => y.key === req.key); if (x) x.after = written })
      logRevert(io, p, back[0]!, back.length)
    }
  }
  return { review: reviewOf(io, store, req.key), kept }
}

/** 목록: 검토를 기다리는 노트(바뀐 곳 수)와 확인된 노트 쓰기 시도. rid를 주면 그 프로젝트 노트만, 'library'면 개념노트만 */
export function listEdits(io: TargetIo, store: AgentEditStore, scope?: string, readOnly = false): { reviews: EditReviewRow[]; attempts: EditAttempt[]; suggestions: Suggestion[] } {
  const inScope = (t0: EditTarget) => !scope || (scope === 'library' ? t0.kind === 'concept' : t0.kind === 'note' && t0.rid === scope)
  const reviews: EditReviewRow[] = []
  const first = store.read(readOnly)
  for (const p of first.pending.filter((x) => inScope(x.target))) {
    let v: ReviewView | null = null
    try {
      if (readOnly) {
        // 읽기만 하는 목록은 노트 목록을 캐시에서 읽는다: 기다리는 노트마다 프로젝트의 모든 노트 파일을 다시 읽지 않게
        const st = readTarget(io, p.target, false)
        const q = withInfoOf(p, st.text)
        const base = carryUserEdits(q, st.text)?.base ?? q.base
        const hunks = diffBlocks(splitBlocks(base), splitBlocks(st.text))
        if (hunks.length) v = { key: p.key, target: p.target, title: st.title, since: p.since, updated: p.updated, agents: agentsOf(p), notes: p.notes, hash: st.hash, hunks, bundles: bundlesOf(followed(q, st.text), hunks) }
      } else v = reviewOf(io, store, p.key)
    } catch { continue }
    if (!v) continue
    const sources = v.target.kind === 'note' ? [...new Map(v.hunks.flatMap((h) => claimLinks(h.current)).map(({ task, claim, mark }) => [refKey({ task, claim, mark }), { task, claim, mark }])).values()] : []
    reviews.push({ key: v.key, target: v.target, title: v.title, since: v.since, updated: v.updated, agents: v.agents, changes: v.hunks.length, bundles: v.bundles.length, ...(sources.length && { sources }) })
  }
  // 읽기만 하는 목록은 기록을 한 번만 읽는다. 아니면 reviewOf가 기록을 고쳤을 수 있어 끝에 한 번 더 읽는다
  const d = readOnly ? first : store.read()
  // 붙일 문단이 그사이 바뀐 새 글은 지금 붙을 자리로 보인다 (승인할 때와 같은 셈)
  let suggestions = (d.suggestions ?? []).filter((x) => inScope(x.target)).sort((a, b) => a.at.localeCompare(b.at))
  for (const x of new Map(suggestions.filter((s) => s.add).map((s) => [s.key, s])).values()) {
    try { suggestions = relocate(suggestions, x.key, readTarget(io, x.target, false, true).text) } catch { /* 지워진 노트의 제안은 그대로 */ }
  }
  return { reviews: reviews.sort((a, b) => a.since.localeCompare(b.since)), attempts: d.attempts.filter((a) => inScope(a.target)).sort((a, b) => a.at.localeCompare(b.at)), suggestions: inWrittenOrder(suggestions) }
}
