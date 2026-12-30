// 맡긴 일 (작업 탭, workbench/tasks/*.md). 요청·응답 모양은 @rw/core/contract/tasks
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/tasks'
import { AnswerQuestionBody, TypesBody } from '@rw/core/contract/taskReview'
import { parseBody, replies } from '../contract.js'
import path from 'node:path'
import * as H from '@rw/core/contract/history'
import { lastChange } from '../fileHistory.js'
import { answerTask, checkpointTask, createTask, judgeTask, nextTask, scanTasks, readTask, reportTask, RULES_DOC, taskPath } from '../tasks.js'
import { otherBranch } from '../agentOverview.js'
import { reportTask2, taskOfChat } from '../taskReport2.js'
import { writesFormat2 } from '../taskFormat2.js'
import { AttemptBody, AttemptFixBody, AttemptReply, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { fixAttempt, readAttempts, recordAttempt } from '../taskAttempts.js'
import { readRuns, recordReview, recordRun } from '../taskRuns.js'
import { convertInChat, convertsMany, startConvert } from '../taskConvert.js'
import { startReview, withOld } from '../proofReview.js'
import { AgentEditStore } from '../agentEditsStore.js'
import { guardOf, keepReport, taskTarget, type Held, type OwnGuard } from '../taskOwn.js'
import { TaskOpinions } from '../taskOpinions.js'
import { holderOf, mainOf } from '../taskHolder.js'
import { keepClaim, startTask } from '../taskStart.js'
import { answerQuestion, cancelEnd, checkTask, closeTask, confirmEnd, judgeClaim, readMarks, reopenTask, saveOpinion, savePlan, saveSection, saveStatement, saveTitle, saveTypes } from '../taskVerdict.js'
import { checkedBody, lostCommits, material, startRunCheck } from '../runCheck.js'
import { LIBRARY_RID } from '@rw/core'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { startOk } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

export function registerTasks(app: FastifyInstance, ctx: RouteContext): void {
  const { taskWbOf: wbOf } = ctx // 라이브러리의 작업도 다룬다
  type P = { rid: string; id: string }
  const editsOf = () => new AgentEditStore(AgentEditStore.fileFor(ctx.registry.configDir, ctx.registry.libraryPath))
  /** 그 대화에 정해 둔 모델. 앱이 모르면(앱 밖 에이전트 · 없는 대화 · 모델을 고르지 않은 대화) 비운다: 실행 기록의 model 칸 */
  const modelOfChat = (chat: string | undefined): string | undefined => {
    if (!chat || !ctx.agentChats) return undefined
    try { return ctx.agentChats.get(chat).model } catch { return undefined }
  }
  /** 앱이 일 하나만 시켜 연 대화면 그 일. 검산이 아닌 일(뜻 점검 · 증명 검토)의 대화는 실행을 적지 않는다 */
  const askedIn = (rid: string, chat: string | undefined) => (chat && ctx.agentChats?.list().some((c) => c.id === chat && (c.rid === rid || !!c.scope.also?.includes(rid))) ? ctx.agentChats.askedOf(chat) : undefined)
  const checkIn = (rid: string, chat: string | undefined) => {
    const asked = askedIn(rid, chat)
    if (asked && asked.kind !== 'run-check') throw new WorkbenchError(403, t('이 대화는 실행을 적지 않습니다.', 'This conversation does not record runs.'))
    return asked
  }
  const chatIn = (body: unknown): string | undefined => (body && typeof body === 'object' && 'chat' in body && typeof body.chat === 'string' ? body.chat : undefined)
  const agentOf = (req: { headers: Record<string, unknown> }): string | undefined => { const v = req.headers['x-rw-agent']; return typeof v === 'string' && v.trim() ? v.trim() : undefined }
  /** 사용자만 하는 것: 에이전트 이름표(x-rw-agent)가 붙은 요청은 거절한다 (옛 형식의 판단 · 답 · 다음 지시, 형식 2의 판정 · 1절 · 5절 · 확인 · 닫기) */
  const userOnly = (req: { headers: Record<string, unknown> }) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('판정 · 확인 요청의 답 · 다음 지시 · 작업의 글 고치기 · 확인 · 닫기는 사용자가 앱에서 직접 합니다. 에이전트 도구로는 하지 못합니다', 'Only the user judges, answers review requests, starts next instructions, edits the text of a task, confirms and closes a task, in the app. Agent tools cannot'))
  }
  /** 맡긴 일 전부 (최근에 맡긴 것부터). 보고서 본문(body)도 함께. rules = 규칙 문서 경로 (에이전트에게 줄 말에 넣는다) */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/tasks', replies(C.TaskScan), async (req): Promise<C.TaskScan> => {
    const wb = wbOf(req.params.rid)
    return { ...scanTasks(wb), rules: RULES_DOC, ...(writesFormat2(wb) ? { format2: true } : {}) }
  })
  app.get<{ Params: P }>('/api/researches/:rid/tasks/:id', replies(C.TaskOne), async (req): Promise<C.TaskOne> => ({ task: readTask(wbOf(req.params.rid), req.params.id) }))
  /** 보고서 정보 칸 「기본정보」의 고친 때 (11/30 8e): 작업 파일의 마지막 커밋과 커밋 전 고침 */
  app.get<{ Params: P }>('/api/researches/:rid/tasks/:id/last', replies(H.FileLastChange), async (req): Promise<H.FileLastChange> => {
    const wb = wbOf(req.params.rid)
    readTask(wb, req.params.id)
    return lastChange(wb.repo, path.relative(wb.repo, taskPath(wb, req.params.id)).split(path.sep).join('/'))
  })
  /** 맡기기 → workbench/tasks/<날짜>-<이름>.md */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/tasks', replies(C.TaskCreated), async (req): Promise<C.TaskCreated> =>
  {
    const { rid } = req.params, body = parseBody(C.NewTaskBody, req.body), byAgent = req.headers['x-rw-agent'] !== undefined
    if (body.start || body.record) userOnly(req) // 새 대화에 맡기기와 기록 전환은 사용자만 (명세 108)
    startOk(req, ctx.agentChats, rid, body.start)
    if (!byAgent) return { ...startTask(wbOf(rid), rid, body, ctx.agentChats), rules: RULES_DOC }
    const wb = wbOf(rid), task = createTask(wb, body, new Date(), true)
    if (task.format === 2) keepReport(editsOf(), taskTarget(rid, wb, task.id), '', task, [], {})
    return { task, rules: RULES_DOC }
  })
  /** 주장으로 남기기 (명세 108 C7): 대화의 답에서 고른 문장을 그 대화의 작업에 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/claims-from-chat', replies(C.ClaimKept), async (req): Promise<C.ClaimKept> => {
    userOnly(req)
    const { rid } = req.params
    return keepClaim(wbOf(rid), rid, parseBody(C.KeepClaimBody, req.body), ctx.agentChats)
  })
  /** 판단 (승인 · 수정 요청 · 멈춤 · 폐기) */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/judge', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: judgeTask(wbOf(req.params.rid), req.params.id, parseBody(C.JudgeBody, req.body)) }
  })
  /** 사용자 확인 요청에 답 */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/answer', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: answerTask(wbOf(req.params.rid), req.params.id, parseBody(C.AnswerBody, req.body)) }
  })
  /** 보고를 적은 뒤, 기본 브랜치가 아닌 브랜치에 적혔으면 그 사실을 답에 붙인다 */
  const withBranch = async <T extends object>(rid: string, done: T) => {
    const other = await otherBranch(wbOf(rid).repo)
    return other ? { ...done, otherBranch: other } : done
  }
  /** 에이전트의 보고: 완료 조건 제안(proposed) 또는 결과(result). MCP task_report가 부른다 (10/21) */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/report', replies(C.TaskOne), async (req): Promise<C.TaskOne> =>
    withBranch(req.params.rid, { task: reportTask(wbOf(req.params.rid), req.params.id, parseBody(C.ReportBody, req.body)) }))
  /** 지금 상태 한 줄 (10/30): MCP task_checkpoint가 부른다 */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/checkpoint', replies(C.TaskOne), async (req): Promise<C.TaskOne> =>
    ({ task: checkpointTask(wbOf(req.params.rid), req.params.id, parseBody(C.CheckpointBody, req.body)) }))
  /** 다음 지시: 맡기기 · 빼기 · 되살리기 */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/next', replies(C.TaskNextDone), async (req): Promise<C.TaskNextDone> => {
    userOnly(req)
    const { rid, id } = req.params, wb = wbOf(rid), now = new Date(), body = parseBody(C.NextBody, req.body)
    startOk(req, ctx.agentChats, rid, body.edit?.start)
    return nextTask(wb, id, body, now, (input) => startTask(wb, rid, input, ctx.agentChats, now).task)
  })
  // ---- 형식 2 (명세 106 PR 2). 요청마다 동기로 끝난다: 작업마다 쓰기가 한 줄로 서고, 한 대화에 작업이 하나만 생긴다 ----
  /** 맡은 대화가 일할 수 없는 작업에 프로젝트의 주 대화가 대신 보고하는가 (12/26) */
  const standsIn = (rid: string, taskId: string | undefined, chat: string | undefined): boolean => {
    if (!taskId || !chat || !ctx.agentChats?.isMain(chat)) return false
    const rows = ctx.agentChats.listAll()
    return mainOf(rows, rid)?.id === chat && !holderOf(rows, rid, readTask(wbOf(rid), taskId))
  }
  /** 형식 2 작업의 보고 (MCP task_report의 새 칸). taskId가 없으면 그 대화의 작업을 찾거나 만든다 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/task-reports', replies(C.Report2Reply), async (req): Promise<C.Report2Reply> =>
  {
    const { rid } = req.params, body = parseBody(C.Report2Body, req.body), { chat } = body
    if (chat && ctx.agentChats?.askedOf(chat)) throw new WorkbenchError(403, t('앱이 검산이나 점검을 시켜 연 대화는 작업 보고를 쓰지 않습니다.', 'A conversation that the app opened for a check does not write task reports: report with the tool for its job.'))
    const wb = wbOf(rid), agent = agentOf(req), edits = editsOf()
    // 사용자가 쓴 문단을 git 기록에서 먼저 읽는다 (명세 156 C13). 그 뒤의 보고는 동기다. 읽는 사이 파일이 바뀌었으면 다시 읽는다
    const now = () => (body.taskId ? readTask(wb, body.taskId) : chat ? taskOfChat(wb, chat) : undefined)
    let guard: OwnGuard | undefined
    for (let task = now(), n = 0; task?.format === 2 && guard?.hash !== task.hash && n < 5; task = now(), n++) guard = await guardOf(edits, wb, rid, task, !!ctx.opts.sandbox)
    const done = (was: string, t2: C.Task, held: Held[]) => { keepReport(edits, taskTarget(rid, wb, t2.id), was, t2, held, { agent, chat }); if (held.length) ctx.broadcast({ type: 'research', research: rid }) }
    return withBranch(rid, reportTask2(wb, body, agent, new Date(), convertsMany(rid, body.taskId, chat, ctx.agentChats), standsIn(rid, body.taskId, chat), { guard, done }))
  })
  /** 실행 기록 하나 덧붙이기 (MCP task_run_add) */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/task-runs', replies(C.RunReply), async (req): Promise<C.RunReply> =>
  {
    const wb = wbOf(req.params.rid), asked = checkIn(req.params.rid, chatIn(req.body))
    const body = parseBody(C.RunBody, asked ? checkedBody(wb, asked, req.body) : req.body)
    const done = recordRun(wb, body, agentOf(req), new Date(), modelOfChat(body.chat), asked && { commit: asked.commit, dir: asked.dir })
    if (asked && body.chat) ctx.agentChats?.askedReported(body.chat, body.checks?.result !== 'unable')
    return done
  })
  /** 한 작업의 실행 기록 (runs.jsonl) */
  app.get<{ Params: P }>('/api/researches/:rid/tasks/:id/runs', replies(C.TaskRuns), async (req): Promise<C.TaskRuns> => {
    const wb = wbOf(req.params.rid)
    readTask(wb, req.params.id)
    const { runs, duplicates, skipped, reviews } = readRuns(wb, req.params.id)
    return { runs, duplicates, skipped, lost: await lostCommits(wb.codeRepo, runs), ...(reviews.length ? { reviews: withOld(wb, req.params.id, reviews) } : {}) }
  })
  /** 시도의 시작이나 끝 덧붙이기 (MCP task_attempt_start · task_attempt_end, 명세 180) */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/task-attempts', replies(AttemptReply), async (req): Promise<AttemptReply> => {
    if (askedIn(req.params.rid, chatIn(req.body))) throw new WorkbenchError(403, t('앱이 검산이나 점검을 시켜 연 대화는 시도를 적지 않습니다.', 'A conversation that the app opened for a check does not record attempts.'))
    return recordAttempt(wbOf(req.params.rid), parseBody(AttemptBody, req.body), agentOf(req))
  })
  /** 사용자가 시도의 이름 · 방법 · 바꾼 것 · 쓴 근거를 고친다. 이유와 예상은 고치지 못한다 */
  app.post<{ Params: P & { aid: string } }>('/api/researches/:rid/tasks/:id/attempts/:aid/fix', replies(TaskAttempts), async (req): Promise<TaskAttempts> => {
    userOnly(req)
    return fixAttempt(wbOf(req.params.rid), req.params.id, req.params.aid, parseBody(AttemptFixBody, req.body))
  })
  /** 한 작업의 시도 기록 (attempts.jsonl, 명세 180) */
  app.get<{ Params: P }>('/api/researches/:rid/tasks/:id/attempts', replies(TaskAttempts), async (req): Promise<TaskAttempts> => {
    const wb = wbOf(req.params.rid)
    readTask(wb, req.params.id)
    return readAttempts(wb, req.params.id)
  })
  /** 라이브러리의 작업은 독립 검산 · 증명 검토를 아직 받지 않는다: 코드가 짝 저장소에 있어 사본과 대화를 여는 길이 다르다 */
  const ownCode = (rid: string) => { if (rid === LIBRARY_RID) throw new WorkbenchError(409, t('라이브러리의 작업은 아직 독립 검산과 증명 검토를 받지 않습니다. 코드가 다른 저장소에 있습니다.', 'Tasks in the library cannot get an independent check or a proof review yet. Their code is in another repository.')) }
  /** 독립 검산을 연다 (명세 110): 원래 대화를 보지 않은 새 대화가 그 실행을 다시 돌린다 */
  app.post<{ Params: P & { run: string } }>('/api/researches/:rid/tasks/:id/runs/:run/check', replies(C.RunCheckStarted), async (req): Promise<C.RunCheckStarted> => {
    userOnly(req)
    ownCode(req.params.rid)
    const { rid, id, run } = req.params, wb = wbOf(rid)
    if (!writesFormat2(wb)) throw new WorkbenchError(409, t('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다.', 'This repository has not turned on writing task format 2.'))
    const body = parseBody(C.RunCheckBody, req.body)
    startOk(req, ctx.agentChats, rid, body.start)
    return { chat: await startRunCheck(wb, rid, id, run, body, ctx.agentChats) }
  })
  /** 옛 형식 작업 옮기기를 연다 (명세 113): 새 대화 하나가 고른 작업을 차례로 옮긴다 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/task-converts', replies(C.RunCheckStarted), async (req): Promise<C.RunCheckStarted> => {
    userOnly(req)
    const { rid } = req.params, body = parseBody(C.ConvertStart, req.body)
    startOk(req, ctx.agentChats, rid, body.start)
    return { chat: startConvert(wbOf(rid), rid, body, ctx.agentChats) }
  })
  /** 작업 하나를 옮긴다 (MCP task_convert). 옮기라고 연 대화만, 고른 작업만 */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/convert', replies(C.ConvertReply), async (req): Promise<C.ConvertReply> => {
    const { rid, id } = req.params
    return convertInChat(wbOf(rid), rid, id, parseBody(C.ConvertBody, req.body).chat, ctx.agentChats)
  })
  /** 증명 검토를 연다 (명세 110) */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/review', replies(C.RunCheckStarted), async (req): Promise<C.RunCheckStarted> => {
    userOnly(req)
    ownCode(req.params.rid)
    const { rid, id } = req.params, wb = wbOf(rid)
    if (!writesFormat2(wb)) throw new WorkbenchError(409, t('이 저장소는 작업 형식 2로 쓰기를 켜지 않았습니다.', 'This repository has not turned on writing task format 2.'))
    const body = parseBody(C.ReviewStart, req.body)
    startOk(req, ctx.agentChats, rid, body.start)
    return { chat: startReview(wb, rid, id, body, ctx.agentChats) }
  })
  /** 검토 대화의 보고 (MCP proof_review_add). 그 대화만, 연 때 정한 주장과 글에만 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/task-reviews', replies(C.RunReply), async (req): Promise<C.RunReply> => {
    const asked = askedIn(req.params.rid, chatIn(req.body))
    if (asked?.kind !== 'review') throw new WorkbenchError(403, t('앱이 증명 검토를 시켜 연 대화만 적습니다.', 'Only a conversation that the app opened for a proof review records one.'))
    const body = parseBody(C.ReviewBody, req.body)
    const done = recordReview(wbOf(req.params.rid), asked, body, { agent: agentOf(req) ?? 'agent', model: modelOfChat(body.chat) })
    ctx.agentChats?.askedReported(body.chat, body.result !== 'inconclusive')
    return done
  })
  /** 검산 대화의 task_read: 첫 말과 같은 자료만 */
  app.get<{ Params: { rid: string }; Querystring: { chat?: string } }>('/api/researches/:rid/run-check', async (req) => {
    const asked = checkIn(req.params.rid, req.query.chat)
    if (!asked) throw new WorkbenchError(404, t('검산하라고 연 대화가 아닙니다', 'The app did not open this conversation for a check'))
    return material(wbOf(req.params.rid), asked.task, asked.run, asked.criterion)
  })
  /** 그 대화의 작업 (프로젝트 + 대화마다 하나). 없으면 task 없이 */
  app.get<{ Params: { rid: string }; Querystring: { chat?: string } }>('/api/researches/:rid/task-of-chat', replies(C.TaskOfChat), async (req): Promise<C.TaskOfChat> => {
    const task = req.query.chat ? taskOfChat(wbOf(req.params.rid), req.query.chat) : undefined
    return task ? { task } : {}
  })

  // ---- 형식 2에서 사용자가 쓰는 것 (명세 107 PR 1). 사용자만: 에이전트 이름표(x-rw-agent)가 붙은 요청은 거절한다. 저장은 대화를 깨우지 않는다(의견 보내기만 보낸다) ----
  const opinions = new TaskOpinions(() => ctx.agentChats, wbOf, ctx.opts.taskOpinionMs)
  app.addHook('onClose', async () => opinions.close())
  const library = () => ctx.registry.libraryPath
  /** 주장마다 지금 지문(판정 요청의 seen)과, 승인한 주장은 판정 때와 견준 결과. 큰 파일을 다 읽을 때까지 답이 늦을 수 있다 */
  app.get<{ Params: P }>('/api/researches/:rid/tasks/:id/marks', replies(C.TaskMarks), async (req): Promise<C.TaskMarks> => {
    const { rid, id } = req.params
    const marks = await readMarks(wbOf(rid), library(), id)
    return { ...marks, delivery: opinions.state(rid, readTask(wbOf(rid), id)) }
  })
  /** 주장 하나의 판정: 승인 · 기각 · 의견 보내기 · 멈춤으로 두기 · 폐기 */
  app.post<{ Params: P & { cid: string } }>('/api/researches/:rid/tasks/:id/claims/:cid/verdict', replies(C.VerdictReply), async (req): Promise<C.VerdictReply> => {
    userOnly(req)
    const { rid, id, cid } = req.params
    const body = parseBody(C.VerdictBody, req.body)
    const task = await judgeClaim(wbOf(rid), library(), id, cid, body)
    if (body.verdict === 'send-back') opinions.queue(rid, id)
    return { task, delivery: opinions.state(rid, task) }
  })
  /** 전달하지 못한 의견을 지금 보낸다 (대화를 되살린 뒤 · 앱을 다시 켠 뒤) */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/send-opinions', replies(C.VerdictReply), async (req): Promise<C.VerdictReply> => {
    userOnly(req)
    const { rid, id } = req.params
    readTask(wbOf(rid), id)
    opinions.send(rid, id)
    const task = readTask(wbOf(rid), id)
    return { task, delivery: opinions.state(rid, task) }
  })
  /** 1절 저장 · 「계획 승인」(text 없음) · 「승인하고 시작」(start: 승인한 뒤 대화에 시작하라고 보낸다) */
  app.put<{ Params: P }>('/api/researches/:rid/tasks/:id/plan', replies(C.PlanReply), async (req): Promise<C.PlanReply> => {
    userOnly(req)
    const { rid, id } = req.params, body = parseBody(C.PlanBody, req.body)
    const save = () => savePlan(wbOf(rid), id, body)
    return body.start ? opinions.startPlan(rid, id, save) : { task: save() }
  })
  /** 2–4절 저장 (명세 156 PR 5) */
  app.put<{ Params: P }>('/api/researches/:rid/tasks/:id/section', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: saveSection(wbOf(req.params.rid), req.params.id, parseBody(C.SectionBody, req.body)) }
  })
  /** 주장의 문장 고치기 */
  app.put<{ Params: P & { cid: string } }>('/api/researches/:rid/tasks/:id/claims/:cid/statement', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: saveStatement(wbOf(req.params.rid), req.params.id, req.params.cid, parseBody(C.StatementBody, req.body)) }
  })
  /** 유형 정하기 (명세 180) */
  app.put<{ Params: P }>('/api/researches/:rid/tasks/:id/types', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: saveTypes(wbOf(req.params.rid), req.params.id, parseBody(TypesBody, req.body)) }
  })
  /** 물음 하나에 답하기 · 미루기 · 닫기 (명세 180) */
  app.put<{ Params: P & { qid: string } }>('/api/researches/:rid/tasks/:id/questions/:qid', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: answerQuestion(wbOf(req.params.rid), req.params.id, req.params.qid, parseBody(AnswerQuestionBody, req.body)) }
  })
  /** 점검한 때 적기 (명세 180) */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/checked', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: checkTask(wbOf(req.params.rid), req.params.id) }
  })
  /** 5절 저장 */
  app.put<{ Params: P }>('/api/researches/:rid/tasks/:id/opinion', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: saveOpinion(wbOf(req.params.rid), req.params.id, parseBody(C.OpinionBody, req.body)) }
  })
  /** 완료 조건 확인 (주장 없는 작업) */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/end-confirm', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: confirmEnd(wbOf(req.params.rid), req.params.id, parseBody(C.EndConfirmBody, req.body)) }
  })
  /** 완료 조건 확인 취소 */
  app.delete<{ Params: P }>('/api/researches/:rid/tasks/:id/end-confirm', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: cancelEnd(wbOf(req.params.rid), req.params.id) }
  })
  /** 제목 고치기 */
  app.put<{ Params: P }>('/api/researches/:rid/tasks/:id/title', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: saveTitle(wbOf(req.params.rid), req.params.id, parseBody(C.TitleBody, req.body)) }
  })
  /** 작업 멈추기 · 폐기 · 이대로 끝냄 */
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/close', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: closeTask(wbOf(req.params.rid), req.params.id, parseBody(C.CloseBody, req.body)) }
  })
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/reopen', replies(C.TaskOne), async (req): Promise<C.TaskOne> => {
    userOnly(req)
    return { task: reopenTask(wbOf(req.params.rid), req.params.id) }
  })
}
