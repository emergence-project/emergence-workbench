// 「수정 검토」의 댓글을 사용자가 고른 대화로 (12/28 사용자 결정 「어느 대화가 답할지 고르기」, 시안 comment-receiver-3).
// 전에는 이미 노트에 들어간 고침의 댓글을 읽기만 하는 한 번짜리 실행이 답했다: 노트를 쓴 대화의 맥락이 없었다.
// 이제 화면이 받을 대화를 정해 보내고(처음 값은 화면의 commentTo.ts), 그 대화가 다음 차례에 읽어 답하면 답을 댓글의 기록에 덧붙인다.
// 노트를 만든 대화 · 댓글로 연 대화 · 답을 기다리는 댓글은 앱 설정 폴더에 남는다(다시 켜도 이어진다). 연구 저장소에는 대화 id를 적지 않는다
import type { AskedChat, CommentTo, EditTarget, NoteChats } from '@rw/core/contract/agentEdits'
import type { Chat, ChatItem, ChatRow } from '@rw/core/contract/agentChats'
import type { CommentMark } from '@rw/core/contract/commentMark'
import { canTakeComment, LIBRARY_RID } from '@rw/core'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { AgentChats } from './agentChats.js'
import { lineKeyOf } from './agentChatsWithdraw.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const InChat = z.object({ id: z.string(), rid: z.string() })
/** 대화로 보낸 댓글 하나: prompt · line = 그 대화에서 이 말을 찾는 열쇠(agentChatsWithdraw.ts), before = 읽기 전에 앞 차례가 남긴 것의 수(saidBefore), read = 그 대화가 읽었다, done = 답이 붙었거나 끝났다 */
const Asked = z.object({ chat: InChat, key: z.string(), at: z.string(), prompt: z.string(), line: z.string(), before: z.number().optional(), read: z.literal(true).optional(), done: z.literal(true).optional() })
export type Asked = z.infer<typeof Asked>
/** made = 노트를 만든 대화, talk = 그 노트의 댓글로 연 대화 (targetKey → 대화 id), asked = 기록 자리(placeOf) → 댓글 */
const Saved = z.object({ made: z.record(z.string(), z.string()).default({}), talk: z.record(z.string(), z.string()).default({}), asked: z.record(z.string(), Asked).default({}) })
type Saved = z.infer<typeof Saved>
/** 끝난 댓글의 대화 링크를 남겨 두는 수 (오래된 것부터 버린다). 답을 기다리는 것은 버리지 않는다 */
const DONE_MAX = 1000

export const placeOf = (rec: { rid: string; target: string }, id: string): string => `${rec.rid}/${rec.target}/${id}`
/** placeOf의 거꾸로. 기록 대상과 id에는 /가 없다 */
export function readPlace(place: string): { rid: string; target: string; id: string } {
  const [id = '', target = '', ...rid] = place.split('/').reverse()
  return { rid: rid.reverse().join('/'), target, id }
}

/** 앱 설정 폴더의 agent-edits/note-chats-<h>.json. 읽고 쓰는 자리가 둘(노트 만들기 · 수정 검토)이라 쥐고 있지 않고 그때그때 읽는다 */
export class NoteChatStore {
  constructor(private readonly file: string) {}
  /** 제안 기록 파일 옆: edits-<h>.json → note-chats-<h>.json (라이브러리마다 하나) */
  static fileFor(editsFile: string): string { return path.join(path.dirname(editsFile), path.basename(editsFile).replace(/^edits-/, 'note-chats-')) }
  read(): Saved {
    try { return Saved.parse(JSON.parse(fs.readFileSync(this.file, 'utf8'))) } catch { return Saved.parse({}) } // 없거나 깨졌으면 기록이 없는 것으로: 처음 받을 대화가 주 대화가 된다
  }
  update(change: (d: Saved) => void): void {
    const d = this.read()
    change(d)
    const done = Object.entries(d.asked).filter(([, a]) => a.done).sort((a, b) => a[1].at.localeCompare(b[1].at))
    for (const [k] of done.slice(0, Math.max(0, done.length - DONE_MAX))) delete d.asked[k]
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    writeAtomic(this.file, `${JSON.stringify(d, null, 1)}\n`)
  }
  chatsOf(key: string): NoteChats {
    const d = this.read(), made = d.made[key], talk = d.talk[key]
    return { ...(made && { made }), ...(talk && { talk }) }
  }
  /** 그 기록 대상의 댓글이 간 대화들 */
  askedAt(rec: { rid: string; target: string }): AskedChat[] {
    const head = placeOf(rec, '')
    return Object.entries(this.read().asked).filter(([k]) => k.startsWith(head)).map(([k, a]) => ({ id: k.slice(head.length), chat: a.chat, ...(!a.read && !a.done && { waiting: true as const }) }))
  }
}

/** 대화들: 아직 열지 않은 주 대화를 여는 것까지 (FeedbackCardChats) */
export type ChatDoor = Pick<AgentChats, 'list' | 'send' | 'create' | 'hasAccount'> & { openMain(id: string): Chat }
/** 받을 대화를 찾는다: 있는 대화면 그 줄, 새 대화면 null. 받을 수 없으면 던진다. 기록을 남기기 전에 부른다 */
export function receiverOf(chats: ChatDoor, to: CommentTo): ChatRow | null {
  if ('new' in to) {
    if (!chats.hasAccount(to.new.agent ?? 'claude-code', to.new.account)) throw new WorkbenchError(404, t('고른 계정이 이 컴퓨터에 없습니다. 계정을 다시 고르세요.', 'The picked account is not on this computer. Pick one again.'))
    return null
  }
  const c = chats.list().find((x) => x.id === to.chat)
  if (!c || !canTakeComment(c)) throw new WorkbenchError(409, t('그 대화는 댓글을 받을 수 없습니다. 다른 대화를 고르세요', 'That conversation cannot take the comment. Pick another one'))
  return c
}

export interface Letter { target: EditTarget; title: string; mark: CommentMark; /** 대화에 보일 글: 사용자의 댓글 그대로 */ text: string; prompt: string }
/** 고른 대화로 보낸다. 새 대화는 노트 이름을 제목으로 하고 「댓글」 태그가 붙으며, 그 노트의 다음 댓글도 받는다 */
export function deliver(chats: ChatDoor, store: NoteChatStore, to: CommentTo, l: Letter): { chat: { id: string; rid: string }; line: string } {
  let c: Chat
  if ('chat' in to) {
    // 아직 열지 않은 주 대화를 골랐으면 기본 점검을 먼저 시작하고 그 뒤에 읽게 한다 (보내기 카드와 같다)
    if (receiverOf(chats, to)?.unopened) chats.openMain(to.chat)
    c = chats.send(to.chat, { text: l.text, comment: l.mark }, l.prompt)
  } else {
    c = chats.create({ rid: l.target.kind === 'concept' ? LIBRARY_RID : l.target.rid, text: l.text, title: l.title.slice(0, 120), ...to.new }, { comment: l.mark }, l.prompt)
    store.update((d) => { d.talk[l.mark.key] = c.id })
  }
  const it = [...c.items].reverse().find((x) => x.kind === 'user' && x.text === l.text)
  return { chat: { id: c.id, rid: c.rid }, line: it?.kind === 'user' ? lineKeyOf(it) : '' }
}

/** 한 차례에 댓글이 여럿이면 답을 나누는 줄 머리 */
const tagOf = (id: string) => `[#${id}]`
/** 답 하나에서 이 댓글의 것만. 머리가 없으면 답 전체 */
export function answerPart(text: string, id: string): string {
  const lines = text.split('\n'), at = lines.findIndex((l) => l.trim().startsWith(tagOf(id)))
  if (at < 0) return text.replace(/^\s*\[#[^\]\s]+\][^\S\n]*/gm, '').trim()
  const end = lines.findIndex((l, i) => i > at && /^\s*\[#[^\]\s]+\]/.test(l))
  return [lines[at]!.trim().slice(tagOf(id).length), ...lines.slice(at + 1, end < 0 ? undefined : end)].join('\n').trim()
}
const lineAt = (items: readonly ChatItem[], line: string) => items.findIndex((it) => it.kind === 'user' && lineKeyOf(it) === line)
const isSaid = (it: ChatItem): it is Extract<ChatItem, { kind: 'text' }> => it.kind === 'text' && !it.sub && !!it.text.trim()
/** 다음 차례를 기다리는 댓글 줄 뒤에 지금까지 쌓인 글과 차례 끝(result)의 수: 앞 차례의 것이라 이 댓글의 답이 아니다. 기다리지 않으면 없음 */
export function saidBefore(items: readonly ChatItem[], line: string): number | undefined {
  const at = lineAt(items, line), it = items[at]
  return it?.kind === 'user' && it.queued ? items.slice(at + 1).filter((x) => isSaid(x) || x.kind === 'result').length : undefined
}
/**
 * 그 댓글을 읽은 차례에서 에이전트가 마지막에 한 말. before = 읽기 전에 앞 차례가 남긴 것의 수(saidBefore).
 * 차례가 잘 끝난 자리까지만 본다: 그 뒤는 줄 서 있던 다른 말이나 사용자가 이어 쓴 말의 답이다. 멈춘 차례는 이어 하면 그 답까지 본다.
 * failed = 대화가 오류로 끝남: 그 차례를 다 마치지 못했으면 쓰다 만 글을 답으로 삼지 않는다
 */
export function answerTo(items: readonly ChatItem[], line: string, id: string, before = 0, failed = false): string | undefined {
  const at = lineAt(items, line)
  let said: string | undefined, skip = before, whole = false
  for (const it of at < 0 ? [] : items.slice(at + 1)) {
    if (!isSaid(it) && it.kind !== 'result') continue
    if (skip-- > 0) continue
    if (it.kind === 'text') said = it.text.trim()
    else if (it.ok) { whole = true; break }
  }
  return said === undefined || (failed && !whole) ? undefined : answerPart(said, id) || undefined
}

/** 답하는 법: 고칠 수 있으면 도구로 고쳐 수정 검토로, 아니면 답만. 넘기는 글은 도구 안내처럼 영어다 */
export function howToAnswer(id: string, tg: EditTarget, edits: boolean, fix: string): string {
  const read = tg.kind === 'concept' ? `concept note ${tg.id} (concept_read)` : tg.kind === 'task' ? `task ${tg.id} in project ${tg.rid} (task_read)` : `note ${tg.file} in project ${tg.rid} (note_read)`
  return [
    `The app puts your last message of this turn under the comment in the edit review, so make that message the answer itself: short, in the user's language. If this turn holds more than one such comment, begin the answer to this one with a line that starts with ${tagOf(id)}. Do not call record_answer for it.`,
    edits ? `If the comment only asks, read what you need and change nothing. If it asks for a change: ${fix}`
      : `You only answer here. Do not change ${read}, even if the comment asks for a change: say what you would change and why.`,
  ].join('\n')
}

/** 이미 노트에 들어간 고침에 단 댓글: 에이전트에게 넘길 글 */
export function discussPrompt(o: { id: string; target: EditTarget; title: string; section?: string; before: string; now: string; reason?: string; earlier: { by: string; text: string }[]; text: string; edits: boolean }): string {
  const tg = o.target
  const where = tg.kind === 'concept' ? `concept note ${tg.id}` : `note ${tg.file} in project ${tg.rid}`
  const fix = tg.kind === 'concept'
    ? 'read the note again with concept_read (keep the hash) and change only this part with concept_edit, with a one-line reason. The change goes to the edit review again.'
    : 'read the note again with note_read (keep the hash) and change only this paragraph with note_edit, with a one-line reason. The change goes to the edit review again.'
  return [
    `The user left a comment in the app's edit review on a change an agent made to "${o.title}"${o.section ? ` › ${o.section}` : ''} (${where}). The change is already in the file and waits for the user's approval.`,
    `Text before the change:\n${o.before || '(none: new paragraph)'}`,
    `Text now:\n${o.now || '(none: deleted paragraph)'}`,
    ...(o.reason ? [`Reason given for the change: ${o.reason}`] : []),
    ...(o.earlier.length ? [`Earlier comments on it:\n${o.earlier.map((x) => `- ${x.by}: ${x.text}`).join('\n')}`] : []),
    `The user's comment:\n${o.text}`,
    howToAnswer(o.id, tg, o.edits, fix),
  ].join('\n\n')
}

/** 차례가 답 없이 끝났을 때 댓글 자리에 남기는 앱 글. 기록 파일에 쓰는 글은 한국어 그대로다 (읽는 코드가 한국어로 찾는다) */
export const unanswered = (c: Pick<Chat, 'state'> | undefined, removed: boolean): string => !c ? '답하기 전에 그 대화가 없어졌습니다. 댓글을 다시 보내 주세요.'
  : removed ? '댓글을 대화에서 뺐습니다. 다시 보내 주세요.' : '그 대화가 답을 쓰지 않고 끝났습니다. 까닭은 대화에서 봅니다.'
