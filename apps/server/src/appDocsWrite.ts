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
  addTodo, answerSpec, answerTodo, approvalMarks, approvalWords, approveDoc, approveIdea, cancelDoc, changedAfterApproval, compareDoc, comparedSum, docHunks, docWay, doneTodo, hasChange, mergeDoc, newPrivate, oneLineWords, privateIn,
  readTodo, sameCompared, sameSpec, savedByUser, setFront, TODO_FILE, withBody, type SpecDoc,
} from '@rw/core'
import { APP_RID, type Chat, type NewChatBody } from '@rw/core/contract/agentChats'
import type { SpecClaims } from '@rw/core/contract/appSpecs'
import type { AppDocWrite, AppDocWriteAct, AppDocWriteBody, AppDocWritten } from '@rw/core/contract/appDocs'
import type { z } from 'zod'
import { chatId } from './agentChatsStored.js'
import { bodyOf, digest, Job, messageOf, quoted, safeFile, Store, titleOf, type Did, type Note } from './appDocsJob.js'
import { LIVE } from './agentChatsStored.js'
import type { AppDocsReader, DocNow, PendingDocs } from './appDocs.js'
import { sectionsSum, sha256 } from './appDocsApproval.js'
import { appBranch, type AppWork } from './appWorktree.js'
import { git, gitBuffer, GIT_TIMEOUT } from './git.js'
import { writeIn } from './gitBox.js'
import { highRiskFiles } from './highRisk.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 앱 문서가 보는 대화의 칸 */
export type DocChat = Pick<Chat, 'id' | 'state' | 'items' | 'merged'>
/** 앱 문서가 쓰는 대화의 일 */
export interface DocChats {
  get(id: string): DocChat
  send(id: string, m: { text: string }): unknown
  create(b: NewChatBody, link?: { typed?: boolean; opened?: { id: string; dir: string; branch: string; pr?: { number: number; url: string }; diffSeen: Record<string, string> } }): DocChat
  specClaims(): Promise<SpecClaims>
}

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
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
/** PR을 다시 보기까지: 처음 30분은 부를 때마다, 하루까지는 10분, 그 뒤는 한 시간에 한 번. 이레가 지나면 그만 본다 */
const gapOf = (age: number) => (age < 30 * MIN ? 0 : age < DAY ? 10 * MIN : HOUR)
const STOP = 7 * DAY
export type AppDocsWriter = ReturnType<typeof appDocsWriter>
export function appDocsWriter(d: WriteDeps) {
  const file = path.join(d.configDir, 'app-docs-writes.json'), now = d.now ?? (() => new Date())
  const today = () => now().toLocaleDateString('sv-SE')
  let store: z.infer<typeof Store>
  try { store = Store.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch (e) {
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

  /** 받은 글 위에 고침을 얹는다. but = 얹지 않을 일 (그 일이 얹힐 글을 볼 때) */
  const overlay = (p: string, text: string, from: string | null, but?: Job): string => {
    let out = text
    // 합친 글은 이 컴퓨터가 새 main을 받을 때까지 얹어 둔다
    for (const j of store.jobs) {
      const f = j.files[p]
      if (!f || j === but || j.landed || j.state === 'changed' || j.from !== from) continue
      if (out === f.before) out = f.after
      else if (j.state !== 'merged' && j.state !== 'told' && out !== f.after) { const m = mergeDoc(f.before, f.after, out); if (!m.missed.length) out = m.text }
    }
    return out
  }
  const pending: Pick<PendingDocs, 'text' | 'saved' | 'writes'> = {
    text: (p, text, from) => overlay(p, text, from ?? null),
    saved: (p, from) => store.jobs.filter((j) => !j.landed && j.state !== 'changed' && j.from === (from ?? null) && j.saved.includes(p)).at(-1)?.files[p]?.after ?? null,
    writes: () => store.jobs.map(wire),
  }
  const wire = (j: Job): AppDocWrite => ({
    id: j.id, path: j.path, files: Object.keys(j.files), state: j.state, did: j.did, locked: j.locked, highRisk: highRiskFiles(Object.keys(j.files)).length > 0, pr: j.pr, error: j.error, chat: j.chat, at: j.at,
    undo: j.state === 'merged' && !store.jobs.some((x) => x !== j && x.at > j.at && x.path in j.files),
  })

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
  const alive = (id: string): boolean => { try { return !d.chats?.()?.get(id).merged } catch { return false } }

  // ---------- 사용자가 한 일 ----------
  interface Step { did: Did; line: string; permit?: string; notes?: z.infer<typeof Note>[]; also?: { path: string; before: string; after: string; locked: boolean }[]; /** 사용자가 다섯 칸을 고쳐 저장한 글들 */ saved?: string[] }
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
    if (secret) throw new WorkbenchError(400, t(`공개 저장소에 올리지 않는 글이 있습니다: ${secret}. 이 컴퓨터의 경로와 대화의 링크를 빼세요`, `Some text must not go to the public repository: ${secret}. Remove paths of this computer and links to conversations`))
    const from = cur.source?.id ?? null
    let j = jobOn(cur.path, from)
    if (j && (merging.has(j.id) || j.chat && j.state !== 'told')) throw new WorkbenchError(409, merging.has(j.id) ? t('앞의 고침을 합치는 중입니다. 잠시 뒤 다시 누르세요', 'The earlier change is being merged. Try again in a moment') : t('이 글의 PR을 에이전트에게 맡겼습니다. 끝난 뒤 다시 고치세요', 'An agent has the pull request of this doc. Edit again when it is done'))
    const under = new Map<string, string>()
    if (j) j = await fits(j, all, cur, under)
    const busy = all.find((f) => { const o = jobOn(f.path, from); return o && o !== j })
    if (busy || (j && j.path !== cur.path)) throw new WorkbenchError(409, t(`함께 고친 다른 PR이 아직 끝나지 않았습니다: ${busy?.path ?? cur.path}`, `Another pull request that changes it is not finished yet: ${busy?.path ?? cur.path}`))
    let told: string | null = null
    if (cur.source) {
      told = cur.source.kind === 'chat' ? cur.source.name : await chatOnBranch(cur)
      if (!told) throw new WorkbenchError(409, t('앱 밖의 에이전트가 쓰고 있는 초안입니다. 그 에이전트에게 말하거나, 합친 뒤에 누르세요', 'An agent outside the app is writing this draft. Tell that agent, or press after it is merged'))
    } else if (!j || j.state === 'told') told = await holdingChat(cur.path)
    if (!j) {
      const id = chatId(now())
      j = { id, path: cur.path, from, title: cur.doc ? (typeof cur.doc.title === 'string' ? cur.doc.title : cur.doc.title.ko) : cur.path, locked, files: {}, state: 'queued', did: [], lines: [], permits: [], notes: [], dir: path.join(d.configDir, 'agent-worktrees', id), branch: appBranch(id), pushed: null, pr: null, error: null, chat: told, at: now().toISOString(), landed: false, saved: [], since: '', looked: '', stopped: false }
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
    j.locked ||= locked
    // 승인을 취소했으면 승인했다는 말은 전하지 않는다
    if (s.did === 'cancel') j.notes = j.notes.filter((n) => !n.merged)
    j.since = now().toISOString(); j.at = j.since; j.stopped = false
    if (!j.did.includes(s.did)) j.did.push(s.did)
    j.lines.push(s.line)
    if (s.permit && (locked || s.did === 'words')) j.permits.push(s.permit)
    j.error = null
    if (told) {
      j.state = 'told'; j.chat = told
      const diff = all.map((f) => `${all.length > 1 ? `${f.path}\n` : ''}${diffOf(f.before, f.after)}`).join('\n\n')
      j.notes.push({ open: false, text: `${t(`사용자가 앱 문서에서 이 글에 한 일입니다: ${s.line}`, `The user did this to the doc in App docs: ${s.line}`)}\n${t(`이 대화가 고치고 있는 ${all.map((f) => f.path).join(', ')}에 아래 줄을 그대로 넣어 주세요. 다른 줄은 바꾸지 않습니다.`, `Please put the lines below into ${all.map((f) => f.path).join(', ')}, which this conversation is editing. Change no other line.`)}\n\n\`\`\`diff\n${diff}\n\`\`\`` })
    } else { j.state = 'opening'; j.notes.push(...(s.notes ?? [])) }
    save()
    void pump()
    return { write: wire(j), changed: null }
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
      const raw = overlay(p, p === cur.path ? cur.raw : (await need(p)).raw, j.from, j), has = raw === f.after || hasChange(f.before, f.after, raw)
      put &&= has
      if (has || raw === f.before || (j.state !== 'told' && !mergeDoc(f.before, f.after, raw).missed.length)) { under.set(p, raw); continue }
      if (j.state === 'told') throw new WorkbenchError(409, t('대화에 전한 앞의 고침이 아직 이 글에 없습니다. 그 대화가 넣은 뒤 다시 누르세요', 'The earlier change you sent to the conversation is not in this doc yet. Press again after the conversation puts it in'))
      j.state = 'changed'; j.notes = []; j.error = t('앞에 저장한 것이 그새 바뀐 main의 글과 같은 줄을 고쳐 합칠 수 없습니다', 'The earlier change edits the same lines as the changed doc on main, so it cannot be merged')
      save()
      throw new WorkbenchError(409, t('앞에 저장한 것이 바뀐 글에 맞지 않아 적지 않았습니다. 글 위의 알림에서 앞의 글을 먼저 이어서 고치세요', 'Nothing was written, because your earlier change does not fit the changed doc. Go on with the earlier text first, from the notice above the doc'))
    }
    if (j.state !== 'told' || !put || !all.every((x) => x.path in j.files)) return j
    store.jobs = store.jobs.filter((x) => x !== j)
    return undefined
  }
  /** main의 글을 맡은 앱 안 대화의 PR이 같은 글을 고치고 있으면 그 대화: 거기에 더해야 두 PR이 부딪히지 않는다 */
  async function holdingChat(p: string): Promise<string | null> {
    if (!p.startsWith('.agents/specs/')) return null
    const h = await holderOf(p).catch(() => null)
    return h?.kind === 'chat' && (await d.docs.prsOn(p)).some((x) => x.number === h.pr) ? h.id : null
  }
  async function chatOnBranch(cur: DocNow): Promise<string | null> {
    const claims = await d.chats?.()?.specClaims().catch(() => null)
    const c = claims?.claims.find((x) => x.pr === cur.source?.pr && x.holder.kind === 'chat' && !x.holder.machine)
    return c?.holder.kind === 'chat' ? c.holder.id : null
  }
  const diffOf = (a: string, b: string) => docHunks(a, b).map((h) => [...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`)].join('\n')).join('\n…\n')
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
      ...(spec?.kind === 'spec' && { notes: [{ open: false, text: `${t(`사용자가 맡고 있는 명세를 직접 고쳤습니다: ${cur.path}. 합친 뒤 새 글을 읽고 이어 가세요.`, `The user edited the spec you have: ${cur.path}. Read the new text after it is merged, then go on.`)}\n\n\`\`\`diff\n${diff}\n\`\`\`` }] }),
    })
  }

  const todosIn = (text: string) => { const all = readTodo(text); return [...all.mine, ...all.next, ...all.later] }
  const front = (text: string, fields: Parameters<typeof setFront>[1]): string => {
    try { return setFront(text, fields) } catch { throw new WorkbenchError(409, t('속성의 값이 여러 줄이라 여기서 고칠 수 없습니다. 에이전트에게 말해 고칩니다', 'A property has a value of several lines, so it cannot be edited here. Ask an agent to change it')) }
  }

  async function act(b: Exclude<AppDocWriteBody, { op: 'words' }>): Promise<AppDocWritten> {
    const day = today()
    if (b.op === 'undo') return undo(b.id)
    if (b.op === 'done' || b.op === 'add') {
      const cur = await need(TODO_FILE), text = b.op === 'done' ? doneTodo(cur.text, b.todo) : addTodo(cur.text, words(b.words))
      if (text === null) throw missing()
      // 같은 요청이 두 번 왔다: 이미 있는 할 일이면 더 적지 않는다
      const had = todosIn(cur.text), added = b.op === 'add' && todosIn(text).find((x) => !had.some((y) => y.id === x.id))
      if (b.op === 'add' && (!added || had.some((x) => x.title === added.title))) { const j = jobOn(TODO_FILE); return { write: j ? wire(j) : null, changed: null } }
      const title = b.op === 'done' ? had.find((x) => x.id === b.todo)?.title ?? '' : words(b.words)
      return put(cur, text, { did: b.op, line: `${day} ${b.op === 'done' ? '했음' : '할 일을 더함'}: ${quoted(title)}`, permit: `${day} 사용자가 앱에서 누름` })
    }
    const cur = await need(b.path, b.from), spec = specOf(cur)
    if (b.op === 'answer') {
      const said = words(b.words), text = b.path === TODO_FILE ? b.todo === undefined ? null : answerTodo(cur.text, b.todo, b.id, day, said) : spec && !spec.archived ? answerSpec(cur.text, b.id, day, said) : null
      if (text === null) throw missing()
      const todo = b.todo === undefined ? undefined : todosIn(cur.text).find((x) => x.id === b.todo)
      const q = (b.path === TODO_FILE ? todo?.questions.find((x) => x.id === b.id) : spec?.questions.find((x) => (x.id ?? 'Q') === b.id))?.text ?? b.id
      return put(cur, text, {
        did: 'answer', line: `${day} 물음에 답함: ${quoted(q)}`, permit: `${day} 사용자가 앱에서 답함`,
        notes: [{ open: true, ...(todo && { todo: { id: todo.id, title: todo.title } }), text: `${t('사용자가 물음에 답했습니다.', 'The user answered a question.')}\n${t('글', 'Doc')}: ${b.path}${todo ? ` · ${todo.title}` : ''}\n${t('물음', 'Question')}: ${q}\n${t('답', 'Answer')}: ${said}\n${t('답은 앱이 그 글에 적었습니다. 이 답으로 이어서 해 주세요.', 'The app wrote the answer in that doc. Please go on with it.')}` }],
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
        did: 'approve', line: `${day} 앱에서 「승인」 단추를 누름`, permit: `${day} 사용자가 앱에서 「승인」 단추를 누름`,
        notes: [{ open: false, merged: true, text: t(`사용자가 앱에서 「승인」을 눌렀습니다: ${cur.path}. 승인은 앱이 그 글에 적었습니다. 이어서 해 주세요.`, `The user pressed "Approve" in the app: ${cur.path}. The app wrote the approval in that doc. Please go on.`) }],
      })
    }
    const text = cancelDoc(cur.text, day)
    if (text === null) throw new WorkbenchError(409, t('승인한 글이 아닙니다', 'This doc is not approved'))
    const out = await put(cur, text, {
      did: 'cancel', line: `${day} 앱에서 승인을 취소함`, permit: `${day} 사용자가 앱에서 승인을 취소함`,
      notes: [{ open: false, text: t(`사용자가 승인을 취소했습니다: ${cur.path}. 다시 승인할 때까지 이 명세의 일을 멈추세요. 이 명세의 PR은 합쳐지지 않습니다.`, `The user withdrew the approval: ${cur.path}. Stop work on this spec until it is approved again. Its pull requests will not be merged.`) }],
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
    const j = store.jobs.find((x) => x.id === id && x.state === 'merged')
    if (!j) throw new WorkbenchError(404, t('되돌릴 것을 찾지 못했습니다', 'Nothing to undo'))
    const list = await Promise.all(Object.entries(j.files).map(async ([p, f]) => ({ cur: await need(p), ...f })))
    // 그 뒤에 글이 또 바뀌었으면 바로 되돌리지 않고 바뀐 곳을 보인다
    const other = list.find((x) => x.cur.text !== x.after)
    if (other) return stale(other.cur, other.before)
    const main = list.find((x) => x.cur.path === j.path)!
    return put(main.cur, main.before, { did: 'undo', line: `${today()} 앞의 글로 되돌림${j.pr ? ` (#${j.pr.number})` : ''}`, permit: `${today()} 사용자가 앱에서 「되돌리기」를 누름`, // 함께 한 승인도 되돌리면 앞의 글은 승인한 글이 아닐 수 있다
      saved: j.did.includes('approve') || j.did.includes('cancel') ? [] : j.saved, also: list.filter((x) => x !== main).map((x) => ({ path: x.cur.path, before: x.after, after: x.before, locked: x.cur.locked })) })
  }

  // ---------- GitHub로 보내기 ----------
  const online = d.online ?? (async () => true)
  const mainText = async (dir: string, p: string): Promise<string | null> => {
    const m = /^(\d+) blob ([0-9a-f]+)\t/.exec(await git(dir, ['ls-tree', 'refs/remotes/origin/main', '--', p], { timeout: GIT_TIMEOUT.read }))
    return m && m[1] !== '120000' ? (await blob(dir, m[2]!)) : null
  }
  const blob = (dir: string, sha: string) => gitBuffer(dir, ['cat-file', 'blob', sha], { timeout: GIT_TIMEOUT.read }).then((b) => b.toString('utf8'))
  const nul = (s: string) => s.split('\0').filter(Boolean)
  async function send(j: Job): Promise<void> {
    const want = digest(j), { dir, branch } = await d.work.prepare(j.id)
    j.dir = dir; j.branch = branch; j.state = 'opening'; save()
    const files = Object.entries(j.files)
    if (!j.pushed) for (const [p, f] of files) if (await mainText(dir, p) !== f.before) {
      j.state = 'changed'; j.notes = []; j.error = t(`화면을 연 뒤 main의 글이 바뀌어 PR을 열지 않았습니다: ${p}`, `The doc on main changed after you opened it, so no pull request was opened: ${p}`)
      save()
      await d.work.dispose(dir, branch).catch(() => undefined)
      return
    }
    for (const [p, f] of files) { safeFile(dir, p); await writeIn(dir, p, f.after) }
    const changed = [...nul(await git(dir, ['status', '--porcelain', '--no-renames', '-uall', '-z'])).map((l) => l.slice(3)), ...nul(await git(dir, ['diff', '--name-only', '--no-renames', '-z', 'refs/remotes/origin/main...HEAD']))]
    // 소개 글을 고치면 앱이 그 PR의 소개 조각을 더한다 (appWorktree.ts submit)
    // 올린 뒤 번호를 적기 전에 앱이 멈췄으면 조각이 있는데 번호를 모른다: 그 브랜치의 PR에 묻는다
    const about = changed.some((f) => f.startsWith('apps/web/src/about/prs/')) ? j.pr?.number ?? (await d.work.checks(dir, branch)).pr : undefined
    const other = changed.filter((f) => !(f in j.files) && !(about !== undefined && f === `apps/web/src/about/prs/${about}.json`))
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
    if (j.chat) return // 맡긴 대화가 고치고 합친다
    if (!c.done) { if (await d.work.conflicted?.(j.dir, j.branch)) block(j, t('다른 PR과 부딪혀 합치지 못합니다', 'It conflicts with another pull request')); return }
    if (!c.ok) return block(j, `${t('검사가 떨어졌습니다', 'Checks failed')}: ${c.checks.filter((x) => !['SUCCESS', 'SKIPPED', 'NEUTRAL'].includes(x.state)).map((x) => x.name).join(', ')}`)
    if (await d.work.conflicted?.(j.dir, j.branch)) return block(j, t('다른 PR과 부딪혀 합치지 못합니다', 'It conflicts with another pull request'))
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
    if (!due(j)) return
    const at = now().getTime(), was = j.state
    if (at - sinceOf(j) >= STOP) {
      const why = t('이레 동안 끝나지 않아 더 보지 않습니다. 「다시 시도」를 누르면 다시 봅니다', 'It did not finish in seven days, so the app stopped looking. Press "Try again" to look again')
      j.stopped = true
      return block(j, j.error ? `${j.error} · ${why}` : why)
    }
    j.looked = now().toISOString()
    await follow(j)
    if (j.state !== was) j.since = now().toISOString()
    save()
  }
  const sinceOf = (j: Job) => Date.parse(j.since || j.at)
  /** 지금 PR을 볼 때인가 */
  const due = (j: Job) => !j.stopped && (!j.looked || now().getTime() - Date.parse(j.looked) >= gapOf(now().getTime() - sinceOf(j)))
  /** 할 것이 있는 일. 보낼 것이 없고 볼 때가 아닌 일은 GitHub를 부르지 않는다 */
  const busy = (j: Job): boolean => {
    if (j.state === 'changed') return false
    if (ready(j)) return true
    if (j.state === 'told') return due(j)
    if (j.state === 'merged') return !j.landed
    return !j.pr || (!j.chat && j.state !== 'blocked' && digest(j) !== j.pushed) ? j.state !== 'blocked' : due(j)
  }

  async function step(j: Job, up: boolean): Promise<void> {
    if (j.state === 'changed') return
    if (j.notes.length) await deliver(j).catch((e: unknown) => { console.warn(`앱 문서: 대화에 전하지 못했습니다: ${messageOf(e)}`) })
    if (j.state === 'merged') return j.landed || !up ? undefined : land(j)
    if (j.state === 'told') {
      if (!due(j)) return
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
  async function choose(b: AppDocWriteAct): Promise<AppDocWritten & { chat?: string }> {
    const j = store.jobs.find((x) => x.id === b.id && x.state !== 'merged')
    if (!j) throw new WorkbenchError(404, t('그 고침을 찾지 못했습니다', 'That change was not found'))
    if (merging.has(j.id)) throw new WorkbenchError(409, t('합치는 중입니다', 'It is being merged'))
    if (b.act === 'retry') {
      if (j.state === 'blocked' && (!j.chat || j.stopped)) { j.state = j.pushed ? 'waiting' : 'opening'; j.error = null; j.since = now().toISOString(); j.looked = ''; j.stopped = false; save() }
      void pump()
      return { write: wire(j), changed: null }
    }
    if (b.act === 'hand') {
      if (j.chat) return { write: wire(j), changed: null, chat: j.chat }
      const chats = d.chats?.()
      if (!chats || !j.pr || (j.state !== 'blocked' && j.state !== 'briefing')) throw new WorkbenchError(409, t('맡길 PR이 없습니다', 'There is no pull request to hand over'))
      const text = j.state === 'briefing'
        ? t(`앱 문서에서 고친 고위험 글의 PR #${j.pr.number}입니다. 독립 검토를 받고, 바꾼 것 · 검토가 찾은 것 · 남은 위험을 브리핑해 주세요. 합치기는 제가 허락한 뒤에 합니다.`, `This is pull request #${j.pr.number}, a high-risk doc changed in App docs. Get an independent review and brief me on what changed, what the review found and the remaining risk. Merge only after I allow it.`)
        : t(`앱 문서에서 고친 글의 PR #${j.pr.number}이 막혔습니다: ${j.error ?? ''}\n쓴 글의 뜻은 바꾸지 말고 막힌 것만 고쳐 다시 올려 주세요. 글: ${Object.keys(j.files).join(', ')}`, `Pull request #${j.pr.number} of a doc changed in App docs is blocked: ${j.error ?? ''}\nFix only what blocks it, without changing what the text says, and submit again. Doc: ${Object.keys(j.files).join(', ')}`)
      j.chat = chats.create({ rid: APP_RID, text, title: `PR #${j.pr.number} · ${j.title}`.slice(0, 120) }, { typed: true, opened: { id: j.id, dir: j.dir, branch: j.branch, pr: j.pr, diffSeen: {} } }).id
      j.since = now().toISOString(); j.stopped = false
      save()
      return { write: wire(j), changed: null, chat: j.chat }
    }
    if (running) await running
    // PR이 열려 있으면 닫지 않은 채 잊지 않는다: 닫지 못하면 버리지 않는다. 맡긴 대화의 PR은 닫지 않는다: 브랜치를 지우면 그 대화의 커밋이 사라진다
    if (j.pr && !j.chat && (await d.work.checks(j.dir, j.branch)).pr !== undefined) await closePr(j)
    store.jobs = store.jobs.filter((x) => x !== j)
    save()
    if (!j.chat) await d.work.dispose(j.dir, j.branch).catch(() => undefined)
    // 그새 바뀐 글에는 내가 바꾼 곳을 얹어 돌려준다: 화면이 편집기에서 이어 쓴다
    const cur = j.state === 'changed' ? await d.docs.now(j.path, j.from ?? undefined) ?? await d.docs.now(j.path) : null, f = j.files[j.path]
    if (!cur || !f) return { write: null, changed: null }
    const back = stale(cur, mergeDoc(f.before, f.after, cur.text).text)
    return { ...back, changed: back.changed && { ...back.changed, mine: { base: f.before, text: f.after } } }
  }
  /** 브랜치를 지우면 GitHub가 그 PR을 닫는다. 앱이 올린 커밋일 때만 지운다 */
  const closePr = async (j: Job) => { const head = await git(j.dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read }); await git(j.dir, ['push', `--force-with-lease=refs/heads/${j.branch}:${head}`, 'origin', `:refs/heads/${j.branch}`]) }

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
