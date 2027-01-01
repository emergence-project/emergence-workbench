// 노트 본문·PDF 기록
import type { FastifyInstance } from 'fastify'
import path from 'node:path'
import { readAiKey } from '../aiKey.js'
import { agentAnswer, answeredBy, appendAnswer, applyAnswerFixes, askPrompt, claudeClassifierRunner, questionRunner, recordChatPrompt, replyToRecord } from '../ask.js'
import { repeat } from '../scheduler.js'
import { fixPrompt } from '../recordFix.js'
import { archivePlan, tidyHint } from '../recordArchive.js'
import * as C from '@rw/core/contract/comments'
import { calledRecordAgent } from '../acpCustom.js'
import { LIBRARY_RID, memoWaits } from '@rw/core'
import { agentAnswers, knownOrigin, mainChatOf, originChat, originMessage } from '../recordOrigin.js'
import { parseBody, replies } from '../contract.js'
import { forgetRecordsOutside } from '../commentsRead.js'
import { addComment, classifyComments, isAgentKind, isUserTurnRecord, lastAnsweringAgent, commentSourceFile, checkTextEditable, deleteComment, listComments, listRecords, pendingQuestions, readComments, updateComment } from '../comments.js'
import { materialPath } from '../materials.js'
import { paperPdfFile } from '../papers.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'
import { projectRules } from '../agentRules.js'
import { ClaudeQueue, dailyDue, type DailyRecord, DailyRound } from '../instructions.js'
import { machineName } from '../backup.js'
import { oneComputer } from '../oneComputer.js'

export function registerComments(app: FastifyInstance, ctx: RouteContext): void {
  const { wbOf, repoPath, recordsRoot, opts, registry } = ctx
  /** 지금 Claude가 답을 쓰고 있는 질문 (같은 질문을 두 번 넘기지 않게) */
  const asking = new Set<string>()
  const classifying = new Set<string>()
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/comments', replies(C.CommentOverview), async (req): Promise<C.CommentOverview> => {
    const root = recordsRoot(req.params.rid)
    return {
      files: listComments(root).map((f) => ({ target: f.target, title: f.title, source: f.source, count: f.comments.length })),
      pending: pendingQuestions(root),
    }
  })
  /** 답을 기다리는 에이전트 기록 하나하나 (상단바 알림 종의 「답할 것」, 11/23): 모든 프로젝트와 지식 라이브러리. 수는 research-issues의 records와 같은 규칙 */
  app.get('/api/record-turns', replies(C.RecordTurns), async (): Promise<C.RecordTurns> => {
    const turns: C.RecordTurn[] = []
    const tidy: C.RecordTidy[] = []
    const roots: string[] = []
    for (const rid of [...registry.ids(), ...(registry.libraryPath ? [LIBRARY_RID] : [])]) {
      try {
        const root = recordsRoot(rid)
        roots.push(root)
        const files = listComments(root)
        const hint = tidyHint(files, Date.now(), () => archivePlan(root).reduce((n, m) => n + m.ids.length, 0))
        if (hint) tidy.push({ rid, ...hint })
        for (const f of files) for (const c of f.comments) if (isUserTurnRecord(c)) turns.push({ rid, target: f.target, title: f.title, ...(f.source && { source: f.source }), id: c.id, kind: c.kind, by: c.by ?? lastAnsweringAgent(c) ?? '', body: c.body })
      } catch { /* 저장소가 없거나 읽지 못하면 그 곳은 건너뛴다 */ }
    }
    // 알림 종은 자주 묻는다: 등록을 푼 곳의 기록 기억을 여기서 버린다 (commentsRead.ts)
    forgetRecordsOutside(roots)
    return { turns, tidy }
  })
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/records', replies(C.RecordList), async (req): Promise<C.RecordList> => {
    const rid = req.params.rid
    return { files: listRecords(recordsRoot(rid), rid === LIBRARY_RID ? null : wbOf(rid).readResearch().title).map((f) => knownOrigin(ctx.agentChats, rid, f)) }
  })
  app.get<{ Params: { rid: string; target: string } }>('/api/researches/:rid/comments/:target', replies(C.CommentFile), async (req): Promise<C.CommentFile> =>
    knownOrigin(ctx.agentChats, req.params.rid, readComments(recordsRoot(req.params.rid), req.params.target)))
  app.post<{ Params: { rid: string; target: string } }>('/api/researches/:rid/comments/:target', replies(C.CommentAdded), async (req): Promise<C.CommentAdded> => {
    const body = parseBody(C.NewCommentBody, req.body)
    // 메모에 @로 에이전트를 부르면 질문이 되고, 설정의 「질문 처리」와 상관없이 바로 넘긴다 (11/21 안 A3). 부르지 않은 메모는 그대로 남는다
    const called = (body.kind === '자동' || body.kind === '메모') && !body.by && !!calledRecordAgent(ctx.registry.configDir, body.text)
    const added = addComment(recordsRoot(req.params.rid), req.params.target, called ? { ...body, kind: '질문' } : body)
    if (called) enqueue(req.params.rid, req.params.target, added.entry.id)
    else if (isAgentKind(added.entry.kind)) instantFor(req.params.rid, req.params.target)
    return added
  })
  app.post<{ Params: { rid: string; target: string } }>('/api/researches/:rid/comments/:target/classify', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    const { rid, target } = req.params
    const { baseHash } = parseBody(C.ClassifyBody, req.body)
    const root = recordsRoot(rid)
    const key = `${root}/${target}`
    if (classifying.has(key)) throw new WorkbenchError(409, t('이미 이 기록을 분류하는 중입니다', 'Already sorting this record'))
    classifying.add(key)
    try {
      const sorted = await classifyComments(root, target, baseHash, opts.classify ?? claudeClassifierRunner, repoPath(rid))
      instantFor(rid, target)
      return sorted
    } finally { classifying.delete(key) }
  })
  app.patch<{ Params: { rid: string; target: string; id: string } }>('/api/researches/:rid/comments/:target/:id', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    const { state, color, text, kind, pinned, baseHash } = parseBody(C.CommentChangeBody, req.body)
    // 답이 달린 기록 · 완료 기록의 글은 화면에서 고치지 않는다 (명세 59)
    if (text !== undefined) checkTextEditable(recordsRoot(req.params.rid), req.params.target, req.params.id, text)
    const f = updateComment(recordsRoot(req.params.rid), req.params.target, req.params.id, { state, color, text, kind, pinned }, baseHash)
    // 기록을 완료하면 그 기록의 대화는 보관함으로 (10/28 시안 2절). 도는 대화는 그대로 둔다
    if (state === '끝냄') ctx.agentChats?.archiveRecord(req.params.rid, req.params.target, req.params.id)
    return f
  })
  app.delete<{ Params: { rid: string; target: string; id: string }; Querystring: { baseHash?: string; answers?: string } }>('/api/researches/:rid/comments/:target/:id', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    const baseHash = req.query.baseHash
    if (typeof baseHash !== 'string') throw new WorkbenchError(400, t('baseHash가 필요함', 'baseHash is required'))
    return deleteComment(recordsRoot(req.params.rid), req.params.target, req.params.id, baseHash, req.query.answers === 'true')
  })
  /** 라이브러리 논문의 기록(paper-<키>)이면 그 PDF (설정의 PDF 폴더에 있다, 11/29). 키는 기록 파일의 rw-source(<키>.pdf)에서 읽는다 */
  const libraryPdf = (rid: string, f: C.CommentFile): string | undefined => {
    if (rid !== LIBRARY_RID || !f.target.startsWith('paper-')) return undefined
    try { return paperPdfFile(registry, f.source?.replace(/\.pdf$/i, '') ?? f.target.slice('paper-'.length)) } catch { return undefined }
  }
  /** 질문 · 지시를 맥의 Claude에게 넘기고, 답이 오면 그 아래에 덧붙인다. 답이 올 때까지(몇 분) 기다렸다가 고친 파일을 돌려준다 */
  async function answerWithClaude(rid: string, target: string, id: string): Promise<C.CommentFile> {
    const root = recordsRoot(rid)
    let f = readComments(root, target)
    let q = f.comments.find((c) => c.id === id)
    // 그냥 남긴 메모의 「답 요청」(11/21 안 A3): 사용자가 쓴 메모를 질문으로 바꾸고 넘긴다
    if (q && q.kind === '메모' && !q.by) { f = updateComment(root, target, id, { kind: '질문' }, f.hash); q = f.comments.find((c) => c.id === id) }
    // 에이전트의 메모는 사용자가 글을 달았을 때만 (쓴 대화를 찾지 못한 메모, 12/28): 종류는 메모 그대로 둔다
    const memo = !!q && memoWaits(q)
    if (!q || !isAgentKind(q.kind) && !memo) throw new WorkbenchError(404, t(`질문이나 지시가 없음: ${id}`, `No such question or instruction: ${id}`))
    // 기록은 그 기록의 에이전트 대화로 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ): 기록에는 결과만, 대화는 에이전트 탭에. 기다리지 않는다.
    // 지식 라이브러리(개념노트)의 기록도 대화로 (11/8 14:17 제안 진행). 시험(opts.ask)은 예전처럼 claude -p 한 번
    const chats = ctx.agentChats
    // API 키를 넣었으면(설정 › 에이전트, aiKey.ts) 대화 대신 그 AI가 한 번에 답한다: claude 명령이 없는 컴퓨터
    if (chats && !opts.ask && (rid !== LIBRARY_RID || ctx.registry.libraryPath) && !readAiKey(ctx.registry.configDir)) {
      const repo = repoPath(rid)
      const source = commentSourceFile(root, f)
      const pdf = libraryPdf(rid, f)
      const last = q.answers.at(-1)
      const called = calledRecordAgent(ctx.registry.configDir, q.body ?? '')
      chats.forRecord(rid, { target, id }, {
        kind: q.kind === '지시' ? '지시' : '질문',
        title: ((memo || q.by) && last?.body || q.body || q.quote || f.title).split('\n')[0]!.slice(0, 60),
        shown: (memo || q.by) && last?.body || q.body || q.quote || f.title,
        first: recordChatPrompt(f, id, pdf ?? (source ? path.relative(repo, source) : undefined)),
        ...(last?.by === C.USER_ANSWER_BY && { reply: { shown: last.body, prompt: t(`연구자가 기록에 이어 썼습니다:\n${last.body}`, `The researcher wrote more in the record:\n${last.body}`) } }),
        count: q.answers.length,
        // 글에서 이름으로 부른 에이전트가 답한다. 이름이 없으면 기본 에이전트
        ...(called && { agent: called }),
      })
      return f
    }
    const key = `${rid}/${target}/${id}`
    if (asking.has(key)) throw new WorkbenchError(409, t('Claude가 이미 이 기록에 답을 쓰고 있습니다', 'Claude is already writing an answer to this record'))
    asking.add(key)
    try {
      const repo = repoPath(rid)
      // 라이브러리 논문은 PDF가 있는 폴더에서 묻는다 (11/29 전 논문 정리와 같게)
      const pdf = libraryPdf(rid, f)
      if (pdf) {
        const cwd = path.dirname(pdf), name = path.basename(pdf)
        const answer = await (opts.ask ?? questionRunner(ctx.registry.configDir))({ cwd, file: pdf, prompt: askPrompt(f, id, { repo: cwd, file: name, rules: projectRules(repo) }) })
        return appendAnswer(root, target, id, opts.ask ? 'claude' : answeredBy(ctx.registry.configDir), answer)
      }
      let file: string | undefined
      if (target.startsWith('paper-') && f.source && rid !== LIBRARY_RID) {
        const wb = wbOf(rid)
        try { file = path.relative(repo, materialPath(wb.root, f.source, wb.readResearch().sources)) } catch { /* 찾지 못하면 Claude가 이름으로 찾는다 */ }
      } else {
        const source = commentSourceFile(root, f)
        if (source) file = path.relative(repo, source)
      }
      const answer = await (opts.ask ?? questionRunner(ctx.registry.configDir))({ cwd: repo, ...(file && { file: path.join(repo, file) }), prompt: askPrompt(f, id, { repo, file, rules: projectRules(repo) }) })
      return appendAnswer(root, target, id, opts.ask ? 'claude' : answeredBy(ctx.registry.configDir), answer)
    } finally {
      asking.delete(key)
    }
  }
  app.post<{ Params: { rid: string; target: string; id: string } }>('/api/researches/:rid/comments/:target/:id/answer', replies(C.CommentFile), async (req): Promise<C.CommentFile> =>
    answerWithClaude(req.params.rid, req.params.target, req.params.id))

  /** 「고치게 하기」 (11/21, recordFix.ts): 부른 에이전트가 고치는 일이라고 답한 기록의 대화를 노트 고칠 권한으로 이어 하게 한다. 고친 것은 수정 검토로 */
  app.post<{ Params: { rid: string; target: string; id: string } }>('/api/researches/:rid/comments/:target/:id/fix', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    const { rid, target, id } = req.params
    const f = readComments(recordsRoot(rid), target)
    const q = f.comments.find((c) => c.id === id)
    const chat = ctx.agentChats?.recordChat(rid, target, id)
    if (!q || !chat?.needsEdit) throw new WorkbenchError(409, t('이 기록에는 고치게 할 답이 없습니다', 'This record has no answer to act on'))
    const chats = ctx.agentChats!
    chats.settings(chat.id, { write: 'notes' })
    const shown = t('고치게 하기', 'Have it changed')
    // count는 기록의 글 수와 겹치지 않는 값: 이 차례의 답도 기록에 적힌다
    chats.forRecord(rid, { target, id }, { kind: '지시', title: chat.title, shown, first: fixPrompt(target.startsWith('concept-')), reply: { shown, prompt: fixPrompt(target.startsWith('concept-')) }, count: -(q.answers.length + 1) })
    return f
  })

  /*
   * 질문 · 지시를 맥의 Claude가 하는 때 (설정 › 에이전트, 10/16. 질문도 10/27 피드백): 바로(instant)면 남기거나 이어 쓸 때, 하루 한 번(daily)이면 고른 시각에.
   * 사용자가 남긴 대기 중인 질문 · 지시만 집고, 차례(ClaudeQueue)로 하나씩 한다. 차례가 왔을 때 이미 답이 있으면 건너뛴다.
   */
  const queue = new ClaudeQueue()
  function enqueue(rid: string, target: string, id: string): void {
    queue.add(`${rid}/${target}/${id}`, async () => {
      const q = readComments(recordsRoot(rid), target).comments.find((c) => c.id === id)
      if (q && (isAgentKind(q.kind) && q.state === '대기' && !q.by || memoWaits(q)) && !asking.has(`${rid}/${target}/${id}`)) await answerWithClaude(rid, target, id)
    })
  }
  /** 질문 · 지시마다 따로 고른 때 (10/29 "질문 따로 지시 따로") */
  const modeOf = (kind: string) => (kind === '질문' ? registry.agents.questions : registry.agents.instructions)
  /** 한 기록 파일의 대기 중인 질문 · 지시 가운데 그 종류가 「바로」인 것을 차례에 넣는다 */
  function instantFor(rid: string, target: string): void {
    for (const c of readComments(recordsRoot(rid), target).comments) if (isAgentKind(c.kind) && c.state === '대기' && !c.by && modeOf(c.kind) === 'instant') enqueue(rid, target, c.id)
  }
  // 하루 한 번은 한 컴퓨터만 답한다 (12/27). 개인 저장소가 없으면 이 컴퓨터만 쓰는 것으로 본다 (routes/appDocs.ts와 같다)
  const { feedbackDir, feedbackSync } = opts
  const claims = feedbackDir && opts.feedbackPublish && feedbackSync ? oneComputer({ dir: feedbackDir, machine: machineName(), pull: feedbackSync }) : undefined
  const daily = new DailyRound({
    ...(claims && { claims }),
    // 맡음을 기다리는 사이 답했거나, 지웠거나, 설정을 바꿨으면 뺀다
    pending: ({ rid, target, id }) => {
      try { return readComments(recordsRoot(rid), target).comments.some((c) => c.id === id && isAgentKind(c.kind) && c.state === '대기' && modeOf(c.kind) === 'daily') } catch { return false }
    },
    run: ({ rid, target, id }) => enqueue(rid, target, id),
  })
  let lastDaily: string | null = null
  repeat(app, { name: '하루 한 번 답하기', first: 60_000, every: 60_000, run: async () => {
    const kinds = (['질문', '지시'] as const).filter((k) => modeOf(k) === 'daily')
    const day = kinds.length ? dailyDue(registry.agents.at, new Date(), lastDaily) : null
    if (day) {
      lastDaily = day
      const found: DailyRecord[] = []
      // 멈춤 · 완료 프로젝트는 하루 한 번 모아 돌리지 않는다 (사용자가 그 프로젝트에 바로 쓴 지시는 instantFor가 받는다)
      // 지식 라이브러리의 지시도 함께 모은다 (10/18)
      for (const rid of [...registry.list().filter((x) => x.state === 'active').map((x) => x.id), ...(registry.libraryPath ? [LIBRARY_RID] : [])]) {
        try { for (const p of kinds.flatMap((k) => pendingQuestions(recordsRoot(rid), k))) found.push({ rid, target: p.target, id: p.id }) } catch { /* 저장소가 없거나 읽지 못하면 그 연구는 건너뛴다 */ }
      }
      daily.start(found)
    }
    await daily.step()
  } })
  ;(app as unknown as { instructionQueue?: ClaudeQueue }).instructionQueue = queue

  /** 에이전트가 쓴 답을 질문 · 지시 아래에 덧붙인다 (MCP record_answer, 10/15; 클라우드는 pnpm agent:answer가 같은 agentAnswer를 부른다) */
  app.post<{ Params: { rid: string; target: string; id: string } }>('/api/researches/:rid/comments/:target/:id/answers', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    const { by, body } = parseBody(C.AgentAnswerBody, req.body)
    return agentAnswer(recordsRoot(req.params.rid), req.params.target, req.params.id, by, body)
  })
  /** 기록을 쓴 대화에 보낸다. 이미 새 대화가 이 기록을 맡았으면(쓴 대화를 찾지 못했던 메모) 그 대화가 잇는다. 보내지 못하면 false */
  function toOrigin(rid: string, f: C.CommentFile, q: C.CommentEntry, text: string): boolean {
    const chats = ctx.agentChats, origin = originChat(chats, rid, f.target, q)
    if (!chats || !origin || chats.recordChat(rid, f.target, q.id)) return false
    try { chats.fromRecord(origin.id, { rid, target: f.target, id: q.id, seen: agentAnswers(q) },originMessage(origin, rid, f, q, text)); return true } catch (e) {
      app.log.warn(e, '기록에 단 글을 그 기록을 쓴 대화에 보내지 못함')
      return false
    }
  }
  /**
   * 쓴 대화가 받지 못한 질문 · 지시의 답 (2027-01-01 사용자 결정): 이 기록을 넘겨받은 대화 → 주 대화 → 새 대화.
   * API 키로 한 번에 답하는 컴퓨터에는 받을 대화가 없어, 예전처럼 다음에 일하는 에이전트가 읽는다
   */
  async function toMain(rid: string, f: C.CommentFile, q: C.CommentEntry, text: string): Promise<void> {
    const chats = ctx.agentChats
    if (!chats || opts.ask || readAiKey(registry.configDir)) return
    try {
      const main = chats.recordChat(rid, f.target, q.id) ? undefined : mainChatOf(chats, rid)
      if (main) chats.fromRecord(main.id, { rid, target: f.target, id: q.id, seen: agentAnswers(q) }, originMessage(main, rid, f, q, text, true))
      else await answerWithClaude(rid, f.target, q.id)
    } catch (e) { app.log.warn(e, '기록의 답을 주 대화에 보내지 못함') } // 답은 기록에 남아 있다
  }
  /** 사용자가 질문 · 지시 아래에 이어 쓴다 (10/15). 사용자가 쓴 기록은 다시 대기(에이전트 차례), 에이전트가 쓴 기록은 답함 */
  app.post<{ Params: { rid: string; target: string; id: string } }>('/api/researches/:rid/comments/:target/:id/reply', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    // 사용자의 글로 남으므로 화면의 사용자만. 에이전트의 답은 …/answers로 온다
    if (!fromScreen(req)) throw new WorkbenchError(403, t('기록에 이어 쓰기는 사용자가 화면에서만 합니다. 에이전트의 답은 record_answer로 적습니다', 'Only you can write a follow-up on a record, on the screen. Agents answer with record_answer'))
    const { text } = parseBody(C.ReplyBody, req.body)
    const { rid, target, id } = req.params
    const f = replyToRecord(recordsRoot(rid), target, id, text)
    const q = f.comments.find((c) => c.id === id)
    // 에이전트가 쓴 기록이면 그것을 쓴 대화로 (12/28, recordOrigin.ts). 대화가 없으면 메모는 새 대화가, 질문 · 지시는 주 대화가 받는다 (2027-01-01)
    if (q?.by) {
      if (toOrigin(rid, f, q, text)) return f
      if (memoWaits(q)) enqueue(rid, target, id)
      else if (isAgentKind(q.kind)) await toMain(rid, f, q, text)
      return f
    }
    // @로 부른 기록에 이어 쓰면 설정과 상관없이 바로 넘긴다 (11/21 안 A3)
    // 이 기록을 맡은 대화가 이미 있으면 그 대화가 잇는다: 설정은 새 기록을 누가 언제 맡는지만 정한다 (12/28)
    if (calledRecordAgent(ctx.registry.configDir, q?.body ?? '') || ctx.agentChats?.recordChat(rid, target, id)) enqueue(rid, target, id)
    instantFor(rid, target)
    return f
  })
  /** 답에 든 고침을 노트에 적용한다 (사용자가 "노트에 적용"을 누를 때). { answer: 답 번호, baseHash: 기록 파일 hash } */
  app.post<{ Params: { rid: string; target: string; id: string } }>('/api/researches/:rid/comments/:target/:id/apply', replies(C.CommentFile), async (req): Promise<C.CommentFile> => {
    const { answer, baseHash } = parseBody(C.ApplyAnswerBody, req.body)
    return applyAnswerFixes(recordsRoot(req.params.rid), req.params.target, req.params.id, answer, baseHash)
  })
}
