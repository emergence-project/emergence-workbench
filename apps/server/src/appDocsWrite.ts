/**
 * 앱 문서에서 사용자가 고치고 승인하고 답한 것을 PR로 만들고, 검사가 통과하면 합치고, 되돌린다 (명세 133 PR 5). 고위험: 저절로 합치는 길이다.
 * - 화면의 사용자만 부른다 (routes/appDocs.ts fromScreen). 에이전트가 낸 글은 사용자가 「승인」을 눌러야 여기로 온다.
 * - 글마다 열린 PR 하나: 잇따라 한 일은 그 PR에 더한다. 일마다 바꿀 글 전체를 적어 두므로, 끊기거나 연결이 없어도 다시 보내면 같은 글이 된다.
 * - 새 작업 폴더(appWorktree.ts prepare)에서 그 글만 바꾼다. main의 글이 화면에서 본 글과 다르면 PR을 열지 않고, 다른 파일이 바뀌었으면 올리지 않는다.
 * - 합치기는 appWorktree.ts merge 하나다. 그 안의 관문이 고위험 영역을 막고, 여기서는 riskOk를 주지 않는다: 고위험 글은 맡긴 대화의 허락 카드에서만 합쳐진다.
 * - 저장소에 적는 글에는 이 컴퓨터의 경로와 대화의 링크를 넣지 않는다. 대화에 전할 말은 저장소에 적지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  addTodo, answerSpec, answerTodo, approvalMarks, approvalWords, approveDoc, approveIdea, cancelDoc, changedAfterApproval, compareDoc, comparedSum, docWay, doneTodo, hasChange, mergeDoc, newPrivate, oneLineWords, privateIn,
  readTodo, reviewSpec, sameCompared, sameSpec, savedByUser, TODO_FILE, withBody, type ConditionPick, type Reviewed, type SpecDoc,
} from '@rw/core'
import { APP_RID } from '@rw/core/contract/agentChats'
import type { AppDocWriteAct, AppDocWriteBody, AppDocWritten } from '@rw/core/contract/appDocs'
import type { z } from 'zod'
import { alreadyMerged, answerText, approvedText, approveTell, bodyOf, byApp, cancelText, canUndo, closePr, diffOf, digest, dropText, editedText, front, handText, hasDir, isDue, Job, mainText, messageOf, notFitting, notPublic, notPutYet, nul, onlyMarks, onto, otherPr, outsideDraft, overlay, quoted, safeFile, sinceOf, STOP, stoppedWhy, Store, taken, tellText, titleOf, unstick, wasPushed, wireOf, type Did, type DocChat, type DocChats, type Note } from './appDocsJob.js'
import { isMark, markStep } from './appDocsMarks.js'
import { chatId, LIVE } from './agentChatsStored.js'
import type { AppDocsReader, DocNow, PendingDocs } from './appDocs.js'
import { sectionsSum, sha256 } from './appDocsApproval.js'
import { appBranch, type AppWork } from './appWorktree.js'
import { git, GIT_TIMEOUT } from './git.js'
import { writeIn } from './gitBox.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export type { DocChat, DocChats } from './appDocsJob.js'

export interface WriteDeps {
  docs: Pick<AppDocsReader, 'now' | 'prsOn' | 'list' | 'texts'>
  work: AppWork
  configDir: string
  chats?: () => DocChats | undefined
  /** GitHub에 닿는가. 닿지 않으면 두었다가 다음에 보낸다 */
  online?: () => Promise<boolean>
  /** 합친 뒤 main을 받는다 (화면이 새 글을 읽게) */
  refresh?: () => Promise<unknown>
  /** 승인을 취소한 명세의 PR을 GitHub에서도 멈춘다 */
  stopPr?: (number: number) => Promise<unknown>
  /** 바뀔 때마다 (화면에 알린다) */
  changed?: () => void
  now?: () => Date
}

const KEEP_MERGED = 30
export type AppDocsWriter = ReturnType<typeof appDocsWriter>
export function appDocsWriter(d: WriteDeps) {
  const file = path.join(d.configDir, 'app-docs-writes.json'), now = d.now ?? (() => new Date())
  const today = () => now().toLocaleDateString('sv-SE')
  let store: z.infer<typeof Store>
  try { store = Store.parse(JSON.parse(fs.readFileSync(file, 'utf8'))); store.jobs = store.jobs.map(unstick) } catch (e) {
    // 읽지 못하는 기록은 옆에 남긴다: 아직 올리지 않은 글이 들어 있을 수 있다
    if (fs.existsSync(file)) { console.warn(`앱 문서의 고침 기록을 읽지 못해 옆에 두었습니다: ${messageOf(e)}`); fs.renameSync(file, `${file}.unread-${Date.now()}`) }
    store = { jobs: [], takes: {} }
  }
  const save = (): void => {
    fs.mkdirSync(d.configDir, { recursive: true })
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(store), { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
    d.changed?.()
  }
  const live = (j: Job) => j.state !== 'merged' && j.state !== 'changed'
  const jobOn = (p: string, from: string | null = null) => store.jobs.find((j) => live(j) && p in j.files && j.from === from)
  /** 지금 합치는 중인 일: 그동안은 더 고치지 않는다 (합쳐진 글과 어긋난다) */
  const merging = new Set<string>()
  /** 버리는 중인 일: GitHub에 묻는 동안 pump가 집어 합치지 않게 건너뛴다 */
  const dropping = new Set<string>()

  const pending: Pick<PendingDocs, 'text' | 'saved' | 'marks' | 'writes'> = {
    marks: (p) => {
      const on = store.jobs.filter((j) => j.path === p && !j.landed && j.state !== 'changed' && j.from === null)
      return { pressed: Object.assign({}, ...on.map((j) => j.pressed)) as Job['pressed'], opened: on.flatMap((j) => j.opened ?? []).at(-1) ?? null }
    },
    text: (p, text, from) => overlay(store.jobs, p, text, from ?? null),
    saved: (p, from) => store.jobs.filter((j) => !j.landed && j.state !== 'changed' && j.from === (from ?? null) && j.saved.includes(p)).at(-1)?.files[p]?.after ?? null,
    writes: () => store.jobs.map((j) => wireOf(j, store.jobs)),
  }
  // ---------- 대화에 알리기 ----------
  const holderOf = async (p: string): Promise<{ kind: 'chat'; id: string; pr: number } | { kind: 'outside' } | null> => {
    const chats = d.chats?.()
    if (!chats) return null
    const { claims, error } = await chats.specClaims()
    // 누가 맡았는지 모르는 채로 새 대화를 열지 않는다
    if (error) throw new Error(error)
    const own = new Set(store.jobs.flatMap((j) => (j.pr ? [j.pr.number] : [])))
    const held = claims.filter((c) => sameSpec(c.spec, p) && !own.has(c.pr))
    const mine = held.flatMap((c) => (c.holder.kind === 'chat' && !c.holder.machine ? [{ id: c.holder.id, pr: c.pr }] : []))[0]
    return mine ? { kind: 'chat', ...mine } : held.length ? { kind: 'outside' } : null
  }
  /** 지금 보낼 말: 승인은 main에 합친 뒤에만 알린다 */
  const ready = (j: Job) => j.notes.find((n) => !n.merged || j.state === 'merged')
  /** 전할 말을 한 번만 보낸다: 보내기 전에 지우고 적는다. 보내지 못한 것이 분명하면 되돌린다 */
  async function deliver(j: Job): Promise<void> {
    const chats = d.chats?.()
    for (let note = ready(j); note && chats; note = ready(j)) {
      const key = j.path === TODO_FILE ? null : j.path
      // 전하기로 한 대화가 정해져 있으면 그 대화에만 보낸다: 그사이 맡은 이가 바뀌어도 말이 사라지지 않는다
      const to = j.state === 'told' ? j.chat : j.from?.startsWith('chat:') ? j.from.slice(5) : null
      const h = to ? { kind: 'chat' as const, id: to, pr: 0 } : key ? await holderOf(key) : null
      j.notes = j.notes.filter((x) => x !== note); save()
      try {
        if (h?.kind === 'chat') chats.send(h.id, { text: note.text })
        else if (!h && note.open) {
          const at = note.todo?.id ?? j.path, had = store.takes[at], source = note.todo ? { todo: note.todo.title.slice(0, 200) } : key?.startsWith('.agents/specs/') ? { spec: key } : undefined
          if (had && alive(had)) chats.send(had, { text: note.text })
          else store.takes[at] = chats.create({ rid: APP_RID, text: note.text, title: (note.todo?.title ?? j.title).slice(0, 120), ...(source && { source }) }, { typed: true }).id
        }
      } catch (e) { j.notes.unshift(note); save(); throw e }
      save()
    }
  }
  const exists = (id: string): boolean => { try { return !!d.chats?.()?.get(id) } catch { return false } }
  const alive = (id: string): boolean => { try { return !d.chats?.()?.get(id).merged } catch { return false } }

  // ---------- 사용자가 한 일 ----------
  interface Step { did: Did; line: string; permit?: string; notes?: z.infer<typeof Note>[]; also?: { path: string; before: string; after: string; locked: boolean }[]; /** 사용자가 다섯 칸을 고쳐 저장한 글들 */ saved?: string[]; /** 맡은 대화에 줄을 전할 때 붙이는 조건 */ tell?: string; /** 완료의 확인 (appDocsMarks.ts): 맡은 대화의 브랜치에 더하지 않는다. 에이전트가 올린 커밋으로는 사용자가 눌렀는지 알 수 없다 */ pressed?: Job['pressed']; opened?: string | null }
  const stale = (cur: DocNow, before: string | null = null): AppDocWritten => ({ write: null, changed: { text: cur.text, hash: sha256(cur.text), before } })
  const need = async (p: string, from?: string): Promise<DocNow> => {
    const cur = await d.docs.now(p, from)
    if (!cur) throw new WorkbenchError(404, t('앱 문서에 없는 글입니다', 'Not in the app documents'))
    return cur
  }
  /** 고친 글을 그 글의 열린 일에 더하거나 새 일로 둔다. 보내는 것은 pump가 한다 */
  async function put(cur: DocNow, next: string, s: Step): Promise<AppDocWritten> {
    if (next === cur.text && !s.also?.length) throw new WorkbenchError(400, t('바뀐 것이 없습니다', 'Nothing changed'))
    const all = [{ path: cur.path, before: cur.text, after: next, locked: cur.locked }, ...(s.also ?? [])], locked = all.some((f) => f.locked)
    const secret = all.map((f) => newPrivate(f.before, f.after)).find(Boolean)
    if (secret) throw notPublic(secret)
    const from = cur.source?.id ?? null
    let j = jobOn(cur.path, from)
    if (j && (merging.has(j.id) || j.chat && j.state !== 'told')) throw taken(merging.has(j.id))
    const under = new Map<string, string>()
    if (j) j = await fits(j, all, cur, under)
    const busy = all.find((f) => { const o = jobOn(f.path, from); return o && o !== j })
    if (busy || (j && j.path !== cur.path)) throw otherPr(busy?.path ?? cur.path)
    let told: string | null = null
    if (cur.source) {
      told = cur.source.kind === 'chat' ? cur.source.name : await chatOnBranch(cur)
      if (!told) throw outsideDraft()
    } else if (s.pressed) {
      if (j?.state === 'told') throw notPutYet()
    } else if (!j || j.state === 'told') told = await holdingChat(cur.path, j?.chat ?? null)
    if (!j) {
      const id = chatId(now())
      j = { id, path: cur.path, from, title: cur.doc ? (typeof cur.doc.title === 'string' ? cur.doc.title : cur.doc.title.ko) : cur.path, locked, files: {}, state: 'queued', did: [], lines: [], permits: [], notes: [], dir: path.join(d.configDir, 'agent-worktrees', id), branch: appBranch(id), pushed: null, pr: null, error: null, chat: told, at: now().toISOString(), landed: false, saved: [], pressed: {}, opened: null, since: '', looked: '', stopped: false }
      store.jobs.push(j)
    }
    // 앞에 한 일에 더할 때 그 밑의 글이 바뀌었으면 앞 글도 그 글로 옮긴다: 그대로 두면 남의 고침까지 내 고침으로 보고, 되돌릴 때 함께 지운다.
    // 새 일의 앞 글은 화면에 보인 글이다: 합쳤지만 아직 받지 못한 글이 얹혀 있으면 GitHub의 main은 이미 그 글이다
    for (const f of all) {
      const was = j.files[f.path], other = !!was && changedAfterApproval(was.after, f.before).length > 0
      // 앞의 저장 뒤 다섯 칸이 사용자의 저장 말고 다른 것으로 바뀌었으면, 이 글은 더는 사용자의 저장만이 아니다
      const own = !other && (!!s.saved?.includes(f.path) || (j.saved.includes(f.path) && !changedAfterApproval(f.before, f.after).length))
      j.saved = [...j.saved.filter((p) => p !== f.path), ...(own ? [f.path] : [])]
      j.files[f.path] = { before: (was && under.get(f.path)) ?? was?.before ?? f.before, after: f.after }
    }
    const was = { state: j.state, chat: j.chat }
    j.locked ||= locked
    j.pressed = { ...j.pressed, ...s.pressed }; j.opened ??= s.opened ?? null
    // 승인을 취소했으면 승인했다는 말은 전하지 않는다
    if (s.did === 'cancel') j.notes = j.notes.filter((n) => !n.merged)
    j.since = now().toISOString(); j.at = j.since; j.stopped = false
    if (!j.did.includes(s.did)) j.did.push(s.did)
    j.lines.push(s.line)
    if (s.permit && (locked || s.did === 'words')) j.permits.push(s.permit)
    j.error = null
    if (told) {
      // 맡은 대화가 바뀌었으면 새 대화는 앞의 것을 모른다: 앞에 한 일까지 전한다
      const moved = was.state === 'told' && was.chat !== told
      if (moved) j.notes = []
      j.state = 'told'; j.chat = told
      j.notes.push({ open: false, text: tellText(s.line, all.map((f) => ({ ...f, before: moved ? j.files[f.path]!.before : f.before })), s.tell) })
    } else {
      // 전하기로 한 대화가 더는 이 글을 맡지 않는다: 앱이 PR을 연다. 대화를 남기면 보낼 이가 없는 일이 된다
      if (was.state === 'told') { j.notes = []; j.looked = '' }
      j.state = 'opening'; j.chat = null; j.notes.push(...(s.notes ?? []))
    }
    save()
    void pump()
    return { write: wireOf(j, store.jobs), changed: null }
  }
  /**
   * 앞에 한 일(j)이 지금의 글에 얹혀 보이는가. 얹히지 않았으면 화면의 글에 앞의 고침이 없어, 그 글로 이어 적으면 앞의 고침이 말없이 사라진다:
   * 새로 한 일을 거절하고 앞의 고침은 「그새 바뀜」으로 돌려준다. 대화에 전한 고침이 이미 글에 들어갔으면 끝난 일이라 새 일로 잇는다
   */
  async function fits(j: Job, all: { path: string }[], cur: DocNow, under: Map<string, string>): Promise<Job | undefined> {
    let put = true
    for (const { path: p } of all) {
      const f = j.files[p]
      if (!f) continue
      const raw = overlay(store.jobs, p, p === cur.path ? cur.raw : (await need(p)).raw, j.from, j), has = raw === f.after || hasChange(f.before, f.after, raw)
      put &&= has
      if (has || raw === f.before || (j.state !== 'told' && onto(j, f, raw) !== null)) { under.set(p, raw); continue }
      if (j.state === 'told') throw notPutYet()
      if (byApp(j)) { j.state = 'changed'; j.since = now().toISOString(); j.looked = ''; j.stopped = false; return undefined } // 앱이 적던 견줌과 확인한 결과는 pump가 치운다
      j.state = 'changed'; j.notes = []; j.error = t('앞에 저장한 것이 그새 바뀐 main의 글과 같은 줄을 고쳐 합칠 수 없습니다', 'The earlier change edits the same lines as the changed doc on main, so it cannot be merged')
      save()
      throw notFitting()
    }
    if (j.state !== 'told' || !put || !all.every((x) => x.path in j.files)) return j
    store.jobs = store.jobs.filter((x) => x !== j)
    return undefined
  }
  /** main의 글을 맡은 앱 안 대화의 PR이 같은 글을 고치고 있으면 그 대화: 거기에 더해야 두 PR이 부딪히지 않는다 */
  /** had = 앞에 한 일을 전한 대화. 누가 맡았는지 읽지 못한 것은 맡은 이가 없는 것이 아니다: 그 대화에 이어서 전한다 */
  async function holdingChat(p: string, had: string | null): Promise<string | null> {
    if (!p.startsWith('.agents/specs/')) return null
    try {
      const h = await holderOf(p)
      if (h?.kind === 'chat' && (await d.docs.prsOn(p)).some((x) => x.number === h.pr)) return h.id
      return had && (await d.docs.list()).prs.error ? had : null
    } catch { return had }
  }
  async function chatOnBranch(cur: DocNow): Promise<string | null> {
    const claims = await d.chats?.()?.specClaims().catch(() => null)
    const c = claims?.claims.find((x) => x.pr === cur.source?.pr && x.holder.kind === 'chat' && !x.holder.machine)
    return c?.holder.kind === 'chat' ? c.holder.id : null
  }
  const specOf = (cur: DocNow): SpecDoc | null => cur.doc?.spec ?? null
  /** 직접 고칠 수 있는 글인가: 읽기만인 글과 초안은 아니다 */
  const editable = (cur: DocNow): void => {
    if (cur.source) throw new WorkbenchError(409, t('에이전트가 쓰고 있는 초안입니다. 그 대화에서 고쳐 달라고 말해 주세요', 'An agent is writing this draft. Ask for the change in that conversation'))
    if (docWay(cur.path, { tab: cur.tab, chars: cur.text.length, spec: specOf(cur) }).way === 'read') throw new WorkbenchError(403, t('읽기만 하는 글입니다', 'This doc is read-only'))
  }
  const words = (s: string): string => {
    const bad = privateIn(s)
    if (bad) throw new WorkbenchError(400, t(`공개 저장소에 올리지 않는 글이 있습니다: ${bad}`, `Some text must not go to the public repository: ${bad}`))
    return oneLineWords(s)
  }
  const missing = () => new WorkbenchError(409, t('그새 바뀌어 적지 않았습니다. 새로 읽은 글에서 다시 누르세요', 'The doc changed, so nothing was written. Press again on the new text'))
  /** 다섯 칸이 승인한 그대로인가: 승인한 뒤 바뀐 칸이 있으면, 한 칸을 고친 저장이 다른 칸까지 승인한 것이 되지 않게 승인으로 세지 않는다 */
  const approvedAsIs = (spec: SpecDoc | null): boolean => !!spec?.approved && !spec.changedSections.length
  /** 사용자가 직접 고친 글 (편집기 · 속성) */
  function direct(cur: DocNow, next: string, did: 'save' | 'front'): Promise<AppDocWritten> {
    const spec = specOf(cur), r = spec ? savedByUser(cur.text, next, today()) : { text: next, sections: [] }
    const diff = diffOf(cur.text, r.text).slice(0, 6000), own = r.sections.length > 0 && approvedAsIs(spec)
    return put(cur, r.text, {
      did, line: `${today()} ${did === 'front' ? '속성을 고침' : '글을 직접 고침'}${r.sections.length ? ` (${own ? '승인한 칸' : '바뀐 칸, 승인은 따로 받음'}: ${r.sections.join(' · ')})` : ''}`, permit: `${today()} 사용자가 앱에서 직접 고쳐 저장함`, ...(own && { saved: [cur.path] }),
      ...(spec?.kind === 'spec' && { notes: [{ open: false, text: editedText(cur.path, diff) }] }),
    })
  }

  const todosIn = (text: string) => { const all = readTodo(text); return [...all.mine, ...all.next, ...all.later] }

  async function act(b: Exclude<AppDocWriteBody, { op: 'words' }>): Promise<AppDocWritten> {
    const day = today()
    if (b.op === 'undo') return undo(b.id)
    if (b.op === 'done' || b.op === 'add') {
      const cur = await need(TODO_FILE), text = b.op === 'done' ? doneTodo(cur.text, b.todo) : addTodo(cur.text, words(b.words))
      if (text === null) throw missing()
      // 같은 요청이 두 번 왔다: 이미 있는 할 일이면 더 적지 않는다
      const had = todosIn(cur.text), added = b.op === 'add' && todosIn(text).find((x) => !had.some((y) => y.id === x.id))
      if (b.op === 'add' && (!added || had.some((x) => x.title === added.title))) { const j = jobOn(TODO_FILE); return { write: j ? wireOf(j, store.jobs) : null, changed: null } }
      const title = b.op === 'done' ? had.find((x) => x.id === b.todo)?.title ?? '' : words(b.words)
      return put(cur, text, { did: b.op, line: `${day} ${b.op === 'done' ? '했음' : '할 일을 더함'}: ${quoted(title)}`, permit: `${day} 사용자가 앱에서 누름` })
    }
    if (isMark(b)) {
      const cur = await need(b.path), { text, step } = markStep(b, cur, day, b.op === 'reject' ? words(b.words) : '')
      return put(cur, text, step)
    }
    const cur = await need(b.path, b.from), spec = specOf(cur)
    if (b.op === 'answer') {
      const said = words(b.words), text = b.path === TODO_FILE ? b.todo === undefined ? null : answerTodo(cur.text, b.todo, b.id, day, said) : spec && !spec.archived ? answerSpec(cur.text, b.id, day, said) : null
      if (text === null) throw missing()
      const todo = b.todo === undefined ? undefined : todosIn(cur.text).find((x) => x.id === b.todo)
      const q = (b.path === TODO_FILE ? todo?.questions.find((x) => x.id === b.id) : spec?.questions.find((x) => (x.id ?? 'Q') === b.id))?.text ?? b.id
      return put(cur, text, {
        did: 'answer', line: `${day} 물음에 답함: ${quoted(q)}`, permit: `${day} 사용자가 앱에서 답함`,
        notes: [{ open: true, ...(todo && { todo: { id: todo.id, title: todo.title } }), text: answerText(b.path, todo?.title, q, said) }],
      })
    }
    if (b.op === 'idea') {
      const text = cur.tab === 'goals' && !cur.source ? approveIdea(cur.text, b.title, b.line, day) : null
      if (text === null) throw missing()
      return put(cur, text, { did: 'idea', line: `${day} 비전에 더할 것을 승인함: ${quoted(b.title)}`, permit: `${day} 사용자가 앱에서 「승인」 단추를 누름` })
    }
    // 화면에 보인 글과 파일이 같을 때만 듣는다
    if (sha256(cur.text) !== b.hash) return stale(cur)
    if (b.op === 'save' || b.op === 'front') {
      editable(cur)
      return direct(cur, b.op === 'save' ? withBody(cur.text, b.body) : front(cur.text, b.fields), b.op)
    }
    if (!spec) throw new WorkbenchError(400, t('승인하는 글이 아닙니다', 'This doc is not one to approve'))
    if (b.op === 'approve') {
      if (spec.state !== '승인 기다림') throw new WorkbenchError(409, t('승인을 기다리는 글이 아닙니다', 'This doc is not waiting for approval'))
      if (!cur.commit) throw new WorkbenchError(409, t('아직 커밋하지 않은 초안입니다. 에이전트가 커밋한 뒤 다시 누르세요', 'This draft is not committed yet. Press again after the agent commits it'))
      // 승인 줄에는 승인한 글의 커밋을 적는다: 아직 합치지 않은 고침이 다섯 칸에 있으면 그 글의 커밋이 없다
      if (changedAfterApproval(cur.raw, cur.text).length) throw new WorkbenchError(409, t('고친 글을 합친 뒤에 승인할 수 있습니다', 'You can approve it after the edit is merged'))
      return put(cur, approveDoc(cur.text, approvalWords(day, cur.commit, sectionsSum(cur.text))), {
        tell: approveTell(cur.commit),
        did: 'approve', line: `${day} 앱에서 「승인」 단추를 누름`, permit: `${day} 사용자가 앱에서 「승인」 단추를 누름`,
        notes: [{ open: false, merged: true, text: approvedText(cur.path) }],
      })
    }
    const text = cancelDoc(cur.text, day)
    if (text === null) throw new WorkbenchError(409, t('승인한 글이 아닙니다', 'This doc is not approved'))
    const out = await put(cur, text, {
      did: 'cancel', line: `${day} 앱에서 승인을 취소함`, permit: `${day} 사용자가 앱에서 승인을 취소함`,
      notes: [{ open: false, text: cancelText(cur.path) }],
    })
    void stopPrs(cur.path)
    return out
  }
  async function stopPrs(p: string): Promise<void> {
    const claims = await d.chats?.()?.specClaims().catch(() => null)
    const own = new Set(store.jobs.map((j) => j.pr?.number))
    for (const c of claims?.claims ?? []) if (sameSpec(c.spec, p) && !own.has(c.pr)) await d.stopPr?.(c.pr).catch((e: unknown) => console.warn(`앱 문서: PR #${c.pr}을 초안으로 돌리지 못했습니다: ${messageOf(e)}`))
  }

  async function undo(id: string): Promise<AppDocWritten> {
    const j = store.jobs.find((x) => x.id === id && x.state === 'merged' && canUndo(x))
    if (!j) throw new WorkbenchError(404, t('되돌릴 것을 찾지 못했습니다', 'Nothing to undo'))
    const list = await Promise.all(Object.entries(j.files).map(async ([p, f]) => ({ cur: await need(p), ...f })))
    // 그 뒤에 글이 또 바뀌었으면 바로 되돌리지 않고 바뀐 곳을 보인다
    const other = list.find((x) => x.cur.text !== x.after)
    if (other) return stale(other.cur, other.before)
    const main = list.find((x) => x.cur.path === j.path)!
    return put(main.cur, main.before, { did: 'undo', line: `${today()} 앞의 글로 되돌림${j.pr ? ` (#${j.pr.number})` : ''}`, permit: `${today()} 사용자가 앱에서 「되돌리기」를 누름`,
      // 함께 한 승인도 되돌리면 앞의 글은 승인한 글이 아닐 수 있다
      saved: j.did.includes('approve') || j.did.includes('cancel') ? [] : j.saved, also: list.filter((x) => x !== main).map((x) => ({ path: x.cur.path, before: x.after, after: x.before, locked: x.cur.locked })) })
  }

  // ---------- GitHub로 보내기 ----------
  const online = d.online ?? (async () => true)
  async function send(j: Job): Promise<void> {
    const { dir, branch } = await d.work.prepare(j.id), occupied = !j.pushed && !!j.opened && await mainText(dir, j.opened) !== null
    j.dir = dir; j.branch = branch; j.state = 'opening'; save()
    if (!j.pushed) for (const p of Object.keys(j.files)) {
      // main을 읽는 사이 사용자가 또 눌렀을 수 있다: 읽은 뒤의 글로 견준다
      const main = await mainText(dir, p), f = j.files[p]!
      if (main === f.before && !occupied) continue
      // 확인만 적은 일은 그 조건이 그대로면 새 글에 다시 적는다: 다른 곳이 바뀌었다고 사용자가 누른 것을 버리지 않는다
      const text = main !== null && !occupied && onlyMarks(j) ? onto(j, f, main) : null
      if (main !== null && text !== null) { j.files[p] = { before: main, after: text }; save(); continue }
      j.state = 'changed'; j.notes = []; j.error = t(`화면을 연 뒤 main의 글이 바뀌어 PR을 열지 않았습니다: ${p}`, `The doc on main changed after you opened it, so no pull request was opened: ${p}`)
      save()
      await d.work.dispose(dir, branch).catch(() => undefined)
      return
    }
    const want = digest(j)
    for (const [p, f] of Object.entries(j.files)) {
      if (!j.opened || p !== j.path) { safeFile(dir, p); await writeIn(dir, p, f.after); continue }
      // 「다시 열기」: `archive/`에서 꺼내 옮긴다. 두 번째로 올릴 때는 이미 옮겨 있다
      if (fs.existsSync(path.join(dir, p))) fs.rmSync(safeFile(dir, p))
      await writeIn(dir, j.opened, f.after)
      safeFile(dir, j.opened)
    }
    const changed = [...nul(await git(dir, ['status', '--porcelain', '--no-renames', '-uall', '-z'])).map((l) => l.slice(3)), ...nul(await git(dir, ['diff', '--name-only', '--no-renames', '-z', 'refs/remotes/origin/main...HEAD']))]
    // 소개 글을 고치면 앱이 그 PR의 소개 조각을 더한다 (appWorktree.ts submit)
    // 올린 뒤 번호를 적기 전에 앱이 멈췄으면 조각이 있는데 번호를 모른다: 그 브랜치의 PR에 묻는다
    const about = changed.some((f) => f.startsWith('apps/web/src/about/prs/')) ? j.pr?.number ?? (await d.work.checks(dir, branch)).pr : undefined
    const other = changed.filter((f) => !(f in j.files) && f !== j.opened && !(about !== undefined && f === `apps/web/src/about/prs/${about}.json`))
    if (other.length) throw new Error(t(`그 글과 관계없는 파일이 바뀌어 올리지 않았습니다: ${other.join(', ')}`, `Unrelated files changed, so nothing was pushed: ${other.join(', ')}`))
    const pr = await d.work.submit(dir, branch, { title: titleOf(j), body: bodyOf(j), unboxed: true })
    j.pr = { number: pr.number, url: pr.url }; j.pushed = want
    j.state = digest(j) === want ? 'waiting' : 'opening'; j.since = now().toISOString()
    save()
  }

  const land = async (j: Job): Promise<void> => {
    try { await d.refresh?.(); j.landed = true; save() } catch { /* 연결되면 다시 받는다. 그때까지 합친 글을 얹어 보인다 */ }
  }
  const finish = async (j: Job): Promise<void> => {
    j.state = 'merged'; j.error = null; j.at = now().toISOString()
    // 되돌릴 것이 없는 일(견줌)과 오래된 것은 지운다
    const done = store.jobs.filter((x) => x.state === 'merged').sort((a, b) => b.at.localeCompare(a.at)).slice(KEEP_MERGED).map((x) => x.id)
    store.jobs = store.jobs.filter((x) => !done.includes(x.id))
    save()
    await land(j)
    await deliver(j).catch((e: unknown) => { console.warn(`앱 문서: 대화에 전하지 못했습니다: ${messageOf(e)}`) })
    if (!j.chat) await d.work.dispose(j.dir, j.branch).catch(() => undefined)
    d.changed?.()
  }
  const block = (j: Job, why: string): void => { j.state = 'blocked'; j.error = why; save() }

  async function follow(j: Job): Promise<void> {
    const c = await d.work.checks(j.dir, j.branch)
    if (c.pr === undefined) {
      // 열린 PR이 없다: 다른 곳에서 합쳤거나 닫았다
      if (await d.work.prMerged?.(j.dir, j.branch, j.pr?.number)) return finish(j)
      return block(j, t('PR이 합치지 않고 닫혔습니다', 'The pull request was closed without merging'))
    }
    if (j.chat) { // 맡긴 대화가 고치고 합친다
      const chats = d.chats?.()
      if (chats && !exists(j.chat)) { j.chat = null; block(j, t('맡긴 대화가 없어졌습니다', 'The conversation that had it is gone')) }
      return
    }
    if (!c.done) { if (await d.work.conflicted?.(j.dir, j.branch)) block(j, t('다른 PR과 부딪혀 합치지 못합니다', 'It conflicts with another pull request')); return }
    if (!c.ok) return block(j, `${t('검사가 떨어졌습니다', 'Checks failed')}: ${c.checks.filter((x) => !['SUCCESS', 'SKIPPED', 'NEUTRAL'].includes(x.state)).map((x) => x.name).join(', ')}`)
    if (await d.work.conflicted?.(j.dir, j.branch)) return block(j, t('다른 PR과 부딪혀 합치지 못합니다', 'It conflicts with another pull request'))
    if (!hasDir(j)) return block(j, t('작업 폴더가 없어 앱이 합치지 못합니다. GitHub에서 PR을 합치거나 닫으세요', 'Its work folder is gone, so the app cannot merge it. Merge or close the pull request on GitHub'))
    // 내가 올린 글이 아닌 것이 그 브랜치에 있으면 합치지 않는다
    await git(j.dir, ['fetch', 'origin', `refs/heads/${j.branch}`])
    if (await git(j.dir, ['rev-parse', 'FETCH_HEAD'], { timeout: GIT_TIMEOUT.read }) !== await git(j.dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })) return block(j, t('앱이 올리지 않은 커밋이 그 PR에 있어 합치지 않았습니다', 'The pull request has a commit the app did not push, so it was not merged'))
    if (await d.work.risk?.(j.dir, j.branch)) { if (j.state !== 'briefing') { j.state = 'briefing'; j.error = null; save() } return }
    if (digest(j) !== j.pushed) return
    merging.add(j.id)
    try { await d.work.merge(j.dir, j.branch) } catch (e) {
      if (!await online()) return
      if (await d.work.prMerged?.(j.dir, j.branch, j.pr?.number).catch(() => undefined)) return finish(j)
      return block(j, messageOf(e))
    } finally { merging.delete(j.id) }
    return finish(j)
  }

  /** 대화에 전한 말: 그 대화가 글에 넣었으면 끝난 일이고, 넣지 않은 채 끝났거나 대화가 없어졌으면 사용자에게 돌려준다. 말없이 버리지 않는다 */
  async function told(j: Job): Promise<void> {
    const read = () => Promise.all(Object.entries(j.files).map(async ([p, f]) => {
      const raw = (await d.docs.now(p, j.from ?? undefined) ?? (j.from ? await d.docs.now(p) : null))?.raw ?? null
      return { put: raw !== null && hasChange(f.before, f.after, raw), moved: raw !== f.before }
    }))
    let seen = await read(), chat: DocChat | null = null
    try { chat = d.chats?.()?.get(j.chat ?? '') ?? null } catch { /* 지운 대화 */ }
    // 합친 대화의 글은 main을 받아야 보인다. 받지 못하면 다음에 본다
    if ((!chat || chat.merged) && !seen.every((x) => x.put)) { try { await d.refresh?.() } catch { return } seen = await read() }
    if (seen.every((x) => x.put)) { store.jobs = store.jobs.filter((x) => x !== j); return save() }
    const over = !chat || !!chat.merged || (!j.notes.length && !LIVE.has(chat.state) && seen.some((x) => x.moved) && (j.from !== null || !(await d.docs.prsOn(j.path)).length))
    if (!over) return
    j.state = 'changed'; j.notes = []; j.error = t('전한 대화가 이 글에 넣지 않았습니다', 'The conversation did not put it in this doc')
    save()
  }
  /** PR을 본다. 오래 걸리면 사이를 벌리고, 이레가 지나면 그만 보고 알린다 */
  async function look(j: Job): Promise<void> {
    if (!isDue(j, now().getTime())) return
    const at = now().getTime(), was = j.state
    if (at - sinceOf(j) >= STOP) {
      const why = stoppedWhy()
      j.stopped = true
      return block(j, j.error ? `${j.error} · ${why}` : why)
    }
    j.looked = now().toISOString()
    await follow(j)
    if (j.state !== was) j.since = now().toISOString()
    save()
  }
  /** 할 것이 있는 일. 보낼 것이 없고 볼 때가 아닌 일은 GitHub를 부르지 않는다 */
  const busy = (j: Job): boolean => {
    if (dropping.has(j.id)) return false
    if (j.state === 'changed') return byApp(j) && isDue(j, now().getTime())
    if (ready(j)) return true
    if (j.state === 'told') return isDue(j, now().getTime())
    if (j.state === 'merged') return !j.landed
    return !j.pr || (!j.chat && j.state !== 'blocked' && digest(j) !== j.pushed) ? j.state !== 'blocked' : isDue(j, now().getTime())
  }

  async function step(j: Job, up: boolean): Promise<void> {
    // 차례를 기다리는 사이 버리기 시작했을 수 있다
    if (!busy(j)) return
    if (j.state === 'changed') {
      if (!up) return
      j.looked = now().toISOString(); save()
      return letGo(j)
    }
    if (j.notes.length) await deliver(j).catch((e: unknown) => { console.warn(`앱 문서: 대화에 전하지 못했습니다: ${messageOf(e)}`) })
    if (j.state === 'merged') return j.landed || !up ? undefined : land(j)
    if (j.state === 'told') {
      if (!isDue(j, now().getTime())) return
      j.looked = now().toISOString()
      return told(j)
    }
    if (!up) { if (j.state === 'opening') { j.state = 'queued'; save() } return }
    // 고쳤다가 앞의 글로 되돌려 보낼 것이 없다
    if (!j.pushed && Object.values(j.files).every((f) => f.before === f.after)) { store.jobs = store.jobs.filter((x) => x !== j); save(); return }
    if (j.state === 'opening' && digest(j) === j.pushed) { j.state = 'waiting'; save() }
    try {
      if (!j.chat && j.state !== 'blocked' && digest(j) !== j.pushed) await send(j)
      else if (j.pr) await look(j)
    } catch (e) {
      if (!await online()) { if (!j.pushed) { j.state = 'queued'; save() } return }
      // 앱이 멈춘 사이 올렸을 수 있다: 이미 올린 PR을 읽지 못한 것은 다음에 다시 본다
      if (j.state === 'opening' || j.state === 'queued') block(j, messageOf(e))
      else console.warn(`앱 문서: PR #${j.pr?.number}을 보지 못했습니다: ${messageOf(e)}`)
    }
  }
  let running: Promise<void> | undefined, again = false
  /** 둔 일을 차례로 보낸다. 겹쳐 돌지 않고, 도는 사이 새로 눌렀으면 한 번 더 돈다 */
  function pump(): Promise<void> {
    if (running) { again = true; return running }
    running = (async () => {
      do {
        again = false
        const todo = store.jobs.filter(busy)
        if (!todo.length) break
        const up = todo.some((j) => j.state !== 'told') && await online()
        for (const j of todo) await step(j, up).catch((e: unknown) => console.warn(`앱 문서: ${messageOf(e)}`))
      } while (again)
    })().finally(() => { running = undefined })
    return running
  }

  // ---------- 멈춘 일 ----------
  /** 일을 잊는다. PR이 열려 있으면 닫지 않은 채 잊지 않는다: 닫지 못하면 버리지 않는다. 맡긴 대화의 PR은 닫지 않는다: 브랜치를 지우면 그 대화의 커밋이 사라진다 */
  async function letGo(j: Job): Promise<void> {
    if (!j.chat && await wasPushed(j)) {
      if ((await d.work.checks(j.dir, j.branch)).pr !== undefined) await closePr(j)
      else if (await d.work.prMerged?.(j.dir, j.branch, j.pr?.number)) { await finish(j); throw alreadyMerged() }
    }
    store.jobs = store.jobs.filter((x) => x !== j)
    save()
    if (!j.chat) await d.work.dispose(j.dir, j.branch).catch(() => undefined)
  }
  async function choose(b: AppDocWriteAct): Promise<AppDocWritten & { chat?: string }> {
    const j = store.jobs.find((x) => x.id === b.id && x.state !== 'merged')
    if (!j) throw new WorkbenchError(404, t('그 고침을 찾지 못했습니다', 'That change was not found'))
    if (merging.has(j.id)) throw new WorkbenchError(409, t('합치는 중입니다', 'It is being merged'))
    if (b.act === 'retry') {
      if (j.state === 'blocked' && (!j.chat || j.stopped)) { j.state = j.pushed ? 'waiting' : 'opening'; j.error = null; j.since = now().toISOString(); j.looked = ''; j.stopped = false; save() }
      void pump()
      return { write: wireOf(j, store.jobs), changed: null }
    }
    if (b.act === 'hand') {
      if (j.chat) return { write: wireOf(j, store.jobs), changed: null, chat: j.chat }
      const chats = d.chats?.()
      if (!chats || !j.pr || (j.state !== 'blocked' && j.state !== 'briefing')) throw new WorkbenchError(409, t('맡길 PR이 없습니다', 'There is no pull request to hand over'))
      j.chat = chats.create({ rid: APP_RID, text: handText(j, j.pr.number), title: `PR #${j.pr.number} · ${j.title}`.slice(0, 120) }, { typed: true, opened: { id: j.id, dir: j.dir, branch: j.branch, pr: j.pr, diffSeen: {} } }).id
      j.since = now().toISOString(); j.stopped = false
      save()
      return { write: wireOf(j, store.jobs), changed: null, chat: j.chat }
    }
    dropping.add(j.id)
    try {
      if (running) await running
      if (!store.jobs.includes(j) || j.state === 'merged') throw new WorkbenchError(409, t('그사이 끝났습니다. 새로 읽은 글을 보세요', 'It finished meanwhile. Read the new text'))
      // 이미 전한 줄은 그 대화가 나중에 넣을 수 있다: 버린 것을 알린다
      if (j.state === 'told' && j.chat && !j.notes.length) try { d.chats?.()?.send(j.chat, { text: dropText(j) }) } catch (e) { console.warn(`앱 문서: 버린 것을 대화에 알리지 못했습니다: ${messageOf(e)}`) }
      await letGo(j)
    } finally { dropping.delete(j.id) }
    // 쓴 글을 돌려준다: 지금 글에 내가 바꾼 곳을 얹어 화면이 편집기에서 이어 쓴다. 확인은 편집기에서 이어 쓰지 않는다: 새 글에서 다시 누른다
    const cur = byApp(j) || onlyMarks(j) ? null : await d.docs.now(j.path, j.from ?? undefined) ?? await d.docs.now(j.path), f = j.files[j.path]
    if (!cur || !f) return { write: null, changed: null }
    const back = stale(cur, mergeDoc(f.before, f.after, cur.text).text)
    return { ...back, changed: back.changed && { ...back.changed, mine: { base: f.before, text: f.after } } }
  }
  /** 할 일 하나를 맡은 대화 하나 */
  async function takeTodo(id: string): Promise<{ chat: string }> {
    const chats = d.chats?.(), had = store.takes[id]
    if (!chats) throw new WorkbenchError(404, t('에이전트 대화를 쓸 수 없습니다', 'Agent conversations are not available'))
    if (had && alive(had)) return { chat: had }
    const all = readTodo((await need(TODO_FILE)).text), todo = [...all.next, ...all.later, ...all.mine].find((x) => x.id === id)
    if (!todo) throw missing()
    const chat = chats.create({ rid: APP_RID, text: t(`이 할 일을 해 주세요: ${todo.title}`, `Please do this to-do: ${todo.title}`), title: todo.title.slice(0, 120), source: { todo: todo.title.slice(0, 200) } }, { typed: true }).id
    store.takes[id] = chat; save()
    return { chat }
  }

  // 누른 일은 하나씩: 같은 글에 겹쳐 적지 않는다
  let turn: Promise<unknown> = Promise.resolve()
  const queue = <T>(f: () => Promise<T>): Promise<T> => { const r = turn.then(f); turn = r.catch(() => undefined); return r }
  return {
    pending, pump,
    do: (b: Exclude<AppDocWriteBody, { op: 'words' }>) => queue(() => act(b)),
    /** 말로 맡겨 에이전트가 낸 글을 사용자가 승인했다. 견준 때의 글과 지금 글이 같아야 한다 */
    approveWords: (said: string, files: { path: string; before: string; after: string }[]) => queue(async () => {
      if (!files.length) throw missing()
      const curs = await Promise.all(files.map((f) => need(f.path)))
      for (const [i, cur] of curs.entries()) { editable(cur); if (cur.text !== files[i]!.before) return stale(cur) }
      const done = files.map((f, i) => {
        const cur = curs[i]!
        if (!specOf(cur)) return { path: f.path, before: f.before, after: f.after, locked: cur.locked, sections: [] }
        if (approvalMarks(f.before) !== approvalMarks(f.after)) throw new WorkbenchError(409, t(`「승인」 칸은 「승인」 단추로만 바꿉니다. 견줌 · 고침 줄은 앱만 적습니다: ${f.path}`, `Only the "Approve" button changes the approval section, and only the app writes the comparison and edit lines: ${f.path}`))
        const r = savedByUser(f.before, f.after, today(), '사용자가 말로 맡긴 글을 앱에서 승인함')
        return { path: f.path, before: f.before, after: r.text, locked: cur.locked, sections: approvedAsIs(specOf(cur)) ? r.sections : [] }
      })
      // 허락한 말과 날짜를 PR에 적는다. 함께 고친 글이 잠긴 글일 수도 있어 늘 적는다
      return put(curs[0]!, done[0]!.after, { did: 'words', line: `${today()} 말로 맡겨 고친 글을 승인함`, permit: `사용자의 말 「${quoted(words(said))}」 · ${today()} 앱에서 「승인」 단추를 누름`, also: done.slice(1), saved: done.flatMap((x) => (x.sections.length ? [x.path] : [])) })
    }),
    /** 앱이 견준 결과를 적는다 (appDocsCheck.ts). 다른 줄은 바꾸지 않는다 */
    compared: (p: string, from: string | undefined, commit: string, seen: string, result: string) => queue(async () => {
      const cur = await need(p, from)
      if (!sameCompared(seen, cur.text)) throw missing()
      return put(cur, compareDoc(cur.text, `견줌: ${today()} · ${commit} · 글 \`${comparedSum(seen)}\` · ${oneLineWords(result).slice(0, 300)}`), { did: 'compare', line: `${today()} 견준 결과: ${quoted(result).slice(0, 300)}`, permit: `${today()} 승인하기 전에 견준 결과만 앱이 적음` })
    }),
    /** 확인 대화의 결과를 적는다 (appDocsDone.ts). same = 확인할 때 본 글과 지금 글이 같은가 */
    reviewed: (p: string, same: (cur: DocNow) => boolean, results: readonly Reviewed[], tries: readonly (ConditionPick & { text: string })[]) => queue(async () => {
      const cur = await need(p), text = same(cur) ? reviewSpec(cur.text, results, tries, today()) : null, bad = results.filter((r) => !r.ok)
      if (text === null) throw missing()
      if (text === cur.text) return { write: null, changed: null }
      return put(cur, text, {
        did: 'review', pressed: {}, permit: `${today()} 확인 대화의 결과만 앱이 적음`,
        line: `${today()} ${results.length ? `확인한 결과: ${results.map((r) => `${r.id} ${r.ok ? '맞음' : `어긋남 — ${quoted(r.text).slice(0, 200)}`}`).join(' · ')}` : `해 볼 방법의 초안을 적음: ${tries.map((x) => x.id).join(' · ')}`}`,
        notes: bad.length ? [{ open: false, text: `${t(`다른 에이전트가 명세를 확인해 어긋난 조건을 찾았습니다: ${cur.path}`, `Another agent checked the spec and found conditions that do not hold: ${cur.path}`)}\n${bad.map((r) => `- ${r.id}: ${r.text}`).join('\n')}\n${t('앱이 그 조건의 [x]를 지웠습니다. 고친 뒤 새 근거와 [x]를 적어 주세요.', 'The app cleared the [x] of those conditions. Fix them, then write new evidence and the [x].')}` }] : [],
      })
    }),
    choose: (b: AppDocWriteAct) => queue(() => choose(b)),
    takeTodo: (id: string) => queue(() => takeTodo(id)),
    /** 합치는 모든 길이 지나는 곳에서 부른다: 승인을 취소한 명세의 PR은 합치지 않는다 (routes/appDocs.ts holdCancelled) */
    async held(branch: string): Promise<string | null> {
      const [list, texts] = await Promise.all([d.docs.list(), d.docs.texts()]), off = list.docs.filter((x) => x.spec?.kind === 'spec' && !x.spec.approved && !x.spec.archived).map((x) => x.path)
      const cancelled = off.filter((p) => /앱에서 승인을 취소함/.test(pending.text(p, texts.get(p) ?? '')))
      if (!cancelled.length || !d.work.openPrs) return null
      const pr = (await d.work.openPrs()).find((x) => x.branch === branch)
      return cancelled.find((p) => pr?.link && sameSpec(pr.link.spec, p)) ?? null
    },
    /** 시험: 보내는 일이 끝날 때까지 */
    idle: async () => { await turn; while (running) await running },
  }
}
