// 「수정 검토」의 댓글을 고른 대화로 보내고, 그 차례가 끝나면 답을 댓글의 기록에 덧붙인다 (12/28, noteComments.ts)
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/agentEdits'
import { canEditNote, talksOf } from '@rw/core'
import { plainInfo } from '@rw/core/contract/conceptInfo'
import { AgentEditStore, reviewOf, targetKey, type RecordPlace, type TargetIo } from '../agentEdits.js'
import { OPINION_QUIET_MS, turnOver } from '../agentSuggestChat.js'
import { appendAnswer } from '../ask.js'
import { deleteComment, readComments } from '../comments.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { answerTo, deliver, discussPrompt, NoteChatStore, placeOf, readPlace, receiverOf, saidBefore, unanswered, type ChatDoor } from '../noteComments.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export interface NoteComments {
  store(): NoteChatStore
  /** 사용자가 고른 받을 대화를 확인한다: 화면에서 누른 요청만, 받을 수 있는 대화만. 새 대화의 계정은 라우트가 startOk로 본다. edits = 그 대화가 이 노트를 고칠 수 있는가 */
  check(req: FastifyRequest, to: C.CommentTo, tg: C.EditTarget): { chats: ChatDoor; edits: boolean }
  /** 이미 기록에 남긴 댓글(id)을 그 대화로 보낸다 */
  send(chats: ChatDoor, to: C.CommentTo, o: { rv: C.EditReview; h: C.EditHunk; rec: RecordPlace; id: string; text: string; edits: boolean; n?: number }): void
  /** 대화 하나가 바뀌었다 */
  changed(chat: string): void
  /** 검토에 댓글이 간 대화들을 붙인다 */
  withAsked(rv: C.EditReview | null): C.EditReview | null
}

const storeOf = (at: { configDir: string; libraryPath?: string | undefined }) => new NoteChatStore(NoteChatStore.fileFor(AgentEditStore.fileFor(at.configDir, at.libraryPath)))
/** 에이전트 대화가 이 노트 · 개념노트를 만들었다. 적지 못해도 노트는 만들어졌으니 던지지 않는다 */
export function noteMadeBy(at: Parameters<typeof storeOf>[0], tg: C.EditTarget, chat: string): void {
  try { storeOf(at).update((d) => { d.made[targetKey(tg)] = chat }) } catch (e) { console.warn('[note-chats] 노트를 만든 대화를 적지 못함', e) }
}

export function registerNoteComments(app: FastifyInstance, ctx: RouteContext, h: { edits(): AgentEditStore; io(): TargetIo; notify(tg: C.EditTarget): Promise<void>; /** 제안에 보낸 의견을 거두고 그 글을 준다 */ withdrawOpinion(id: string): Promise<string> }): NoteComments {
  const store = () => storeOf(ctx.registry)
  /** 답을 기다리는 댓글이 있는 대화들: 대화가 바뀔 때마다 파일을 읽지 않게 */
  const open = new Set(Object.values(store().read().asked).filter((a) => !a.done).map((a) => a.chat.id))
  const quiet = new Map<string, NodeJS.Timeout>()
  app.addHook('onClose', async () => { for (const x of quiet.values()) clearTimeout(x); quiet.clear() })

  const left = (chat: string) => Object.entries(store().read().asked).filter(([, a]) => a.chat.id === chat && !a.done)
  const notifyKey = (key: string): void => {
    const tg = targetOf(key)
    if (tg) void h.notify(tg).catch((e: unknown) => app.log.warn(e, '댓글의 답을 화면에 알리지 못함'))
  }
  /** 차례가 끝난 대화의 댓글마다 답을 붙인다 */
  function settle(chat: string): void {
    const chats = ctx.agentChats
    if (!chats) return
    const c = chats.list().some((x) => x.id === chat) ? chats.get(chat) : undefined
    // 사용자가 멈춘 차례는 끝난 것이 아니다: 대화에서 이어 하면 그때 답이 온다
    if (c && (!turnOver(c) || c.state === 'stopped')) return
    for (const [place, a] of left(chat)) {
      const st = chats.messageState(chat, a.prompt, a.line)
      if (st === 'waiting') continue
      const rec = readPlace(place)
      try {
        const root = ctx.recordsRoot(rec.rid), q = readComments(root, rec.target).comments.find((x) => x.id === rec.id)
        // 그사이 다른 에이전트가 답했거나 사용자가 기록을 지웠으면 덧붙이지 않는다
        if (q?.state === '대기') {
          const said = c && c.state !== 'error' ? answerTo(c.items, a.line, rec.id, a.before) : undefined
          appendAnswer(root, rec.target, rec.id, said && c ? c.agent : '앱', said ?? unanswered(c, st === 'removed'))
        }
      } catch (e) { app.log.warn(e, '댓글의 답을 기록에 붙이지 못함') }
      store().update((d) => { const x = d.asked[place]; if (x) x.done = true })
      notifyKey(a.key)
    }
    if (!left(chat).length) open.delete(chat)
  }
  function changed(chat: string): void {
    if (!open.has(chat)) return
    clearTimeout(quiet.get(chat))
    for (const [place, a] of left(chat)) {
      const st = ctx.agentChats?.messageState(chat, a.prompt, a.line), read = st === 'taken'
      // 기다리는 동안 앞 차례가 쓴 글을 세어 둔다: 읽은 뒤에는 어디까지가 앞 차례의 것인지 알 수 없다
      const before = st === 'waiting' ? saidBefore(ctx.agentChats?.get(chat).items ?? [], a.line) : undefined
      if (before !== undefined && before !== (a.before ?? 0)) store().update((d) => { const x = d.asked[place]; if (x) x.before = before })
      if (read === !!a.read) continue
      store().update((d) => { const x = d.asked[place]; if (!x) return; if (read) x.read = true; else delete x.read })
      notifyKey(a.key)
    }
    quiet.set(chat, setTimeout(() => { quiet.delete(chat); try { settle(chat) } catch (e) { app.log.warn(e, '댓글을 받은 대화가 끝났는지 보지 못함') } }, OPINION_QUIET_MS).unref())
  }
  // 앱을 다시 켰을 때: 그사이 끝난 대화의 답을 붙인다
  app.addHook('onReady', async () => { for (const id of open) changed(id) })

  const withAsked = (rv: C.EditReview | null): C.EditReview | null => {
    const asked = rv?.record ? store().askedAt(rv.record) : []
    return rv && asked.length ? { ...rv, asked } : rv
  }

  app.get<{ Querystring: { key?: string } }>('/api/agent-edits/note-chats', replies(C.NoteChats), async (req): Promise<C.NoteChats> => {
    if (!req.query.key) throw new WorkbenchError(400, t('key가 필요함', 'key is required'))
    // 주제 폴더로 옮긴 노트의 경로로 물어도 같은 노트다: 적을 때와 같은 열쇠로 찾는다
    const tg = targetOf(req.query.key)
    return store().chatsOf(tg ? targetKey(tg) : req.query.key)
  })

  /** 「새 대화로 바꾸기」: 아직 읽지 않은 댓글을 대화와 기록에서 거두고 글을 돌려준다. 읽기 시작했으면 거두지 않는다 */
  app.post('/api/agent-edits/comment/withdraw', replies(C.CommentWithdrawn), async (req): Promise<C.CommentWithdrawn> => {
    const b = parseBody(C.CommentWithdrawBody, req.body)
    byScreen(req)
    if ('suggestion' in b) return { ok: true, text: await h.withdrawOpinion(b.suggestion) }
    const rv = reviewOf(h.io(), h.edits(), b.key), rec = rv?.record
    const place = rec && placeOf(rec, b.record), a = place ? store().read().asked[place] : undefined
    if (!rec || !place || !a || a.done) throw new WorkbenchError(404, t('기다리는 댓글이 없습니다. 다시 열어 주세요', 'No waiting comment. Open it again'))
    if (!ctx.agentChats?.withdraw(a.chat.id, a.prompt, a.line, withdrawnNote())) throw new WorkbenchError(409, alreadyRead())
    const root = ctx.recordsRoot(rec.rid), f = readComments(root, rec.target), text = f.comments.find((x) => x.id === b.record)?.body ?? ''
    if (text) deleteComment(root, rec.target, b.record, f.hash, true)
    store().update((d) => { delete d.asked[place] })
    await h.notify(rv.target)
    return { ok: true, text }
  })

  return {
    store, changed, withAsked,
    check(req, to, tg) {
      byScreen(req)
      const chats = ctx.agentChats
      if (!chats) throw new WorkbenchError(409, t('이 컴퓨터에서는 대화에 보낼 수 없습니다', 'Conversations are not available on this computer'))
      const row = receiverOf(chats, to)
      return { chats, edits: !row || canEditNote(row, tg) }
    },
    send(chats, to, o) {
      const { rv, h: hunk, rec, id } = o, place = placeOf(rec, id)
      const said = talksOf(hunk, readComments(ctx.recordsRoot(rec.rid), rec.target).comments).filter((c) => c.id !== id)
      const base = plainInfo(hunk.base).slice(0, 200), quote = plainInfo(hunk.current || hunk.base).slice(0, 2000)
      const prompt = discussPrompt({ id, target: rv.target, title: rv.title, ...(hunk.section && { section: hunk.section }), before: plainInfo(hunk.base), now: plainInfo(hunk.current), ...(hunk.reason && { reason: hunk.reason.reason }),
        earlier: said.slice(-6).flatMap((c) => [{ by: 'user', text: c.body }, ...c.answers.map((a) => ({ by: a.by === '사용자' ? 'user' : a.by, text: a.body.slice(0, 2000) }))]), text: o.text, edits: o.edits })
      const mark = { key: rv.key, target: rv.target, title: rv.title, record: id, ...(o.n && { n: o.n }), ...(quote && { quote }), ...(base && { base }) }
      const at = new Date().toISOString(), sent = deliver(chats, store(), to, { target: rv.target, title: rv.title, mark, text: o.text, prompt })
      const read = chats === ctx.agentChats && ctx.agentChats.messageState(sent.chat.id, prompt, sent.line) === 'taken'
      store().update((d) => { d.asked[place] = { chat: sent.chat, key: rv.key, at, prompt, line: sent.line, ...(read && { read: true as const }) } })
      open.add(sent.chat.id)
      changed(sent.chat.id)
    },
  }
}

/** 거둔 댓글 줄 대신 대화에 남기는 한 줄 */
export const withdrawnNote = () => t('사용자가 이 댓글을 거뒀습니다. 다른 대화에 보냅니다', 'The user withdrew this comment to send it to another conversation')
export const alreadyRead = () => t('그 대화가 이미 이 댓글을 읽었습니다. 답을 기다려 주세요', 'That conversation has already read this comment. Wait for the answer')

/** 어느 대화에 말할지는 사용자만 정한다: 에이전트 도구로 다른 대화에 사용자의 말을 넣지 못하게 */
function byScreen(req: FastifyRequest): void {
  if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('댓글을 받을 대화는 사용자가 화면에서 고릅니다', 'Only the user picks which conversation takes a comment'))
}

/** targetKey의 거꾸로 */
function targetOf(key: string): C.EditTarget | null {
  if (key.startsWith('concept:')) return { kind: 'concept', id: key.slice(8) }
  const m = /^note:([^:]+):(.+)$/.exec(key)
  return m ? { kind: 'note', rid: m[1]!, file: m[2]! } : null
}
