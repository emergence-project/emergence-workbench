// 에이전트용 입구(mcp.ts)의 맡긴 일 도구: task_list · task_read · task_add · task_report · task_run_add(실행 기록, 명세 106) · task_attempt_start · task_attempt_end(시도 기록, 명세 180) · task_checkpoint(지금 상태 한 줄, 10/30).
// mcp.ts에서 떼어 냄 (10/30, 구조 래칫). 앱 서버 API만 부르고 파일을 직접 읽거나 쓰지 않는다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LIBRARY_RID } from '@rw/core'
import { z } from 'zod'
import { registerOutputTools } from './mcpOutputs.js'
import type { ChatAsked } from '@rw/core/contract/agentChats'
import * as C from '@rw/core/contract/tasks'
import { ATTEMPT_OUTCOMES, AttemptReply, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { pick, type Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: boolean; readonly openWorldHint: false; readonly destructiveHint?: false; readonly idempotentHint?: false }
type WriteHints = { readonly readOnlyHint: false; readonly openWorldHint: false; readonly destructiveHint: boolean; readonly idempotentHint: boolean }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const fail = (s: string): Text => ({ content: [{ type: 'text', text: s }], isError: true })
const enc = encodeURIComponent
/** 작업 문서의 앱 주소 (apps/web/src/router.ts의 task): 에이전트가 사용자에게 링크로 건넨다. 주소를 스스로 조립하면 틀린 화면으로 보낸다 */
/** 라이브러리의 작업은 여는 화면이 아직 없어 주소를 주지 않는다 (12/28 피드백) */
const taskScreen = (rid: string, id: string) => (rid === LIBRARY_RID ? undefined : `#/r/${enc(rid)}/k/${enc(id)}`)
const screenNote = (rid: string, id: string) => { const at = taskScreen(rid, id); return at ? ` Link for the user: ${at}` : '' }
/** 앱 서버가 돌려준 맡긴 일 (답에 쓰는 칸만) */
const TaskReply = z.object({ task: z.object({ id: z.string(), file: z.string(), state: z.string(), hash: z.string() }).passthrough() })
const taskOf = (body: unknown) => TaskReply.parse(body).task
/** 보고가 기본 브랜치가 아닌 브랜치의 작업 폴더에 적혔을 때 붙이는 말 */
const branchNote = (o: C.Report2Reply['otherBranch']) => (o ? ` Note: this was written on branch ${o.branch}, not ${o.defaultBranch}, because the repository is checked out there. Tell the user.` : '')
/** 형식 2 작업의 계산한 상태와 대화 (목록에 보일 것만) */
const statusOf = (t: Record<string, unknown>) => { const v = C.TaskV2.safeParse(t.v2); return v.success ? { status: v.data.status, ...(v.data.chat ? { chat: v.data.chat } : {}) } : {} }

export function registerTaskTools(server: McpServer, o: {
  project: z.ZodString
  /** GET 하나를 도구 답으로 (shape로 줄여서) */
  call: (url: string, shape: (body: never) => unknown) => Promise<Text>
  /** POST 하나 */
  write: (url: string, payload: unknown) => Promise<Reply>
  ro: Hints
  writeOnce: Hints
  /** 이 입구가 붙은 앱 안 대화: 작업물 건네기(output_add)가 판을 그 대화로 묶는다 */
  chat?: string | undefined
  /** 사용자가 고른 만드는 형식의 문장: output_add의 설명에 (madeNote.ts) */
  made?: string | undefined
  /** 앱 안 연구 대화의 id: 형식 2의 보고 · 실행 기록이 「프로젝트 + 대화」의 작업을 찾거나 만든다. 앱 고치기 · 중앙 대화와 앱 밖 입구는 없다 */
  taskChat?: string | undefined
  /** 앱이 검산하라고 연 대화 (명세 110): task_read는 첫 말과 같은 자료만 준다 */
  asked?: ChatAsked['kind'] | undefined
  /** 옛 형식 작업을 옮기라고 연 대화 (명세 113) */
  converts?: boolean | undefined
  /** GET 하나를 그대로 */
  read: (url: string) => Promise<Reply>
}): void {
  const { project, call, write, ro, writeOnce, taskChat, read } = o
  // 도구 표시를 나눈다 (명세 102 절 5): 보고는 있는 절을 통째로 바꾸므로 덮어씀, 실행 기록은 덧붙이기만 하고 같은 requestId는 다시 보내도 같다
  const overwrites: WriteHints = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  const appends: WriteHints = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  // 작업물 도구 (12/2, mcpOutputs.ts): 맡긴 일처럼 대화가 일한 결과를 앱에 남기는 도구라 여기서 함께 건다
  registerOutputTools(server, o)
  server.registerTool('task_list', {
    title: 'List delegated tasks',
    description: 'Delegated tasks (workbench/tasks/*.md; one file per task, which is also its report): id, title, state (working, proposed, result, done, paused, stopped), agent, conclusion. A format 2 task (format: 2) has no stored state: status is computed (top = closed, recheck, judge, undelivered, confirm, agent, held or done, with the reasons it is the turn of the user). A task with readOnly has a format this app does not know or front matter errors (readOnly.errors: file, line, reason): the app never writes it, so do not report on it or edit its file; tell the user.',
    inputSchema: { project },
    annotations: ro,
  }, async ({ project: rid }) => call(`/api/researches/${enc(rid)}/tasks`, (b: { tasks: Record<string, unknown>[]; diagnostics?: unknown[] }) => ({
    // 읽기 전용 작업(명세 105)은 자리만 채운 state를 보이지 않는다
    tasks: b.tasks.map((t) => (t.readOnly ? pick(t, ['id', 'file', 'title', 'readOnly']) : t.format === 2 ? { ...pick(t, ['id', 'file', 'title', 'format', 'agent', 'topic', 'created', 'checkpoint']), ...statusOf(t) } : pick(t, ['id', 'file', 'title', 'state', 'agent', 'topic', 'created', 'conclusion', 'checkpoint']))),
    ...(b.diagnostics?.length ? { diagnostics: b.diagnostics } : {}),
  })))

  server.registerTool('task_read', {
    title: 'Read delegated task',
    description: 'All fields of one delegated task and its body. Old format: task, done condition, references, things to avoid, results, user answers, judgments; the result format is in rules. '
      + 'Format 2 (format: 2): v2.sections (plan = section 1, summary, process, issues, opinion = section 5, the user\'s opinion: read it before you go on), v2.claims (each with the user\'s verdict and reason; a claim with verdict send-back carries the user\'s comment in reason and is yours to fix; editedAt = the user rewrote its statement: check that the evidence still fits and send that claim again with claims.update), v2.status (computed), v2.reportHash (pass it as baseHash to task_report) and runs (the run records of <id>.runs.jsonl). '
      + 'Without id it returns the task of this conversation (inside the app only), or task: null when the conversation has none yet. A read-only task (unknown format or front matter errors) returns only id, file, title and readOnly with the error positions. screen is the in-app address of the task: link the user to it.',
    inputSchema: { project, id: z.string().optional().describe('Task id from task_list. Omit inside the app to read this conversation\'s task') },
    annotations: ro,
  }, async ({ project: rid, id }) => {
    if (o.asked) return call(`/api/researches/${enc(rid)}/run-check?chat=${enc(taskChat ?? '')}`, (b) => b)
    let task: Record<string, unknown> | undefined
    if (id) {
      const r = await read(`/api/researches/${enc(rid)}/tasks/${enc(id)}`)
      if (!r.ok) return r.error
      task = z.object({ task: z.record(z.string(), z.unknown()) }).parse(r.body).task
    } else {
      if (!taskChat) return fail('Pass id (from task_list): only a conversation inside the app has a task of its own.')
      const r = await read(`/api/researches/${enc(rid)}/task-of-chat?chat=${enc(taskChat)}`)
      if (!r.ok) return r.error
      task = z.object({ task: z.record(z.string(), z.unknown()).optional() }).parse(r.body).task
      if (!task) return text(JSON.stringify({ task: null, note: 'This conversation has no task yet. The first task_report or task_run_add creates it (pass title, and slug when the title is Korean).' }))
    }
    const screen = taskScreen(rid, String(task.id))
    if (task.readOnly) return text(JSON.stringify({ ...pick(task, ['id', 'file', 'title', 'hash', 'readOnly']), screen }))
    if (task.format !== 2) return text(JSON.stringify({ ...task, screen }))
    const runs = await read(`/api/researches/${enc(rid)}/tasks/${enc(String(task.id))}/runs`)
    const tried = await read(`/api/researches/${enc(rid)}/tasks/${enc(String(task.id))}/attempts`)
    const attempts = tried.ok ? TaskAttempts.parse(tried.body) : undefined
    return text(JSON.stringify({ ...task, screen, ...(runs.ok ? { runs: runs.body } : {}), ...(attempts && (attempts.attempts.length || attempts.skipped) ? { attempts } : {}) }))
  })

  // 앱 안 연구 대화는 task_add를 쓰지 않는다 (명세 102 절 5): 다음 일은 보고의 next에 적고, task_add는 앱 밖 에이전트의 인계 용도로만 남는다
  const addTask = server.registerTool('task_add', {
    title: 'Add a task (to-do, handoff, proposal)',
    description: 'Create a task file workbench/tasks/<date>-<name>.md through the app (one task per file; the user sees it in the task tab). Use it for a to-do, a handoff to a later session or a proposal instead of writing the file. <name> comes from slug, else from the English words of the title; a title with no English words gets task-<short hash>. Leave endCondition empty when it is not settled: in the older format the agent who takes the task proposes it first (task_report kind proposal). In a repository with task-format: 2 the task is created in format 2: what you wrote becomes the proposal in section 1 and the user confirms it (no kind proposal). Not offered to research conversations inside the app: there the next task goes in next of task_report, and this tool is for handoffs.',
    inputSchema: {
      project,
      title: z.string().trim().min(1).describe('Task name, up to 80 characters'),
      task: z.string().trim().min(1).describe('What to do'),
      endCondition: z.string().optional().describe('Against what and by which criterion it is finished'),
      topic: z.string().optional().describe('Topic id'),
      agent: z.string().optional().describe('claude-code or codex (default claude-code)'),
      references: z.array(z.string()).optional().describe('Notes, papers or folders to read first'),
      avoid: z.string().optional().describe('What not to do'),
      slug: z.string().max(60).optional().describe('A few English words for the file name (e.g. "regroup theory notes"), useful when the title is Korean'),
    },
    annotations: writeOnce,
  }, async ({ project: rid, ...body }) => {
    const r = await write(`/api/researches/${enc(rid)}/tasks`, body)
    if (!r.ok) return r.error
    const { task: t } = C.TaskCreated.parse(r.body)
    // A format 2 task made by an agent waits for the user to confirm section 1; its legacy state reads "result", which would say the new task is already reported
    return text(`Added task ${t.id} (${t.file}, ${t.format === 2 ? 'format 2: the user confirms section 1 first' : t.state}). Hash: ${t.hash}.${screenNote(rid, t.id)}`)
  })
  if (taskChat) addTask.disable()

  // 한 도구가 두 계약을 받는다 (명세 102 절 11의 Parallel Change): kind가 있으면 옛 형식 작업의 보고, 없으면 형식 2의 보고.
  // 입력을 strict로 받는다: 판정 · 지문 · from · plan-by · 상태 같은 모르는 칸을 조용히 버리지 않고 거절한다
  const evidence = z.object({ kind: z.enum(C.EVIDENCE_KINDS), ref: z.string().optional(), note: z.string().optional(), level: z.enum(C.EVIDENCE_LEVELS).optional().describe('Only with kind lit: full = you read the full text, abstract = the abstract only') }).strict()
  const claimId = z.string().regex(C.CLAIM_ID)
  const extra = {
    uses: z.array(C.ReportUse).optional().describe('Every other theorem this claim rests on (theorem = block label or its name), with each of its conditions checked here: holds and why. A theorem with a condition that does not hold is refused'),
    tried: z.array(C.ReportTried).optional().describe('Methods that failed: method, why, and evidence (run id, counterexample, error) when you confirmed the failure; without evidence it means you gave up. Entries are only added, never removed, and do not change the state of the claim'),
  }
  server.registerTool('task_report', {
    title: 'Report on a delegated task',
    description: 'Write your report into a task instead of editing its file. Two contracts, by task format. '
      + 'FORMAT 2 (no kind; the repository has task-format: 2): only the fields you send change. summary · process · issues are Markdown and each replaces the whole body of its section (2 결론 · 3 과정 · 4 남은 문제); an empty string clears it. '
      + 'A claim is one sentence the user can judge true or false, with its evidence: claims.add (the server assigns C-01…; replaces = id of an older claim this one supersedes) and claims.update (id plus the fields to change; fixing a claim the user sent back returns it to waiting for judgment; a claim that became a different proposition is a new claim, not an update). All of claims is saved or none. '
      + 'Evidence kind: run (ref = run id from task_run_add, e.g. R1), lit (ref = bib key or DOI, note = page or equation), reason (note = the step of section 3 it rests on), user (ref = the record id of what the user said). negative: true means "this does not work", nothing else. '
      + 'next = proposed next tasks (the user starts them); for a topic candidate add near (closest literature), gap, rests (claim ids it rests on) and first (first check). outputs = files, data folders, output ids. '
      + 'plan = your proposal for section 1 (goal, done condition, plan): accepted until the user confirms it (v2.planBy none or agent). Send the whole plan again, with baseHash, to work in what the user says: it replaces your earlier proposal and keeps what the user wrote above it. Keep it short (what, why, when it is done); steps and progress go in process. Wait for the user to confirm. You cannot write section 1 once the user confirmed or edited it (planBy user), nor section 5, verdicts or marks: those are the user\'s, and such fields are rejected. A task the user closed takes no report. '
      + 'The user may edit any section and any claim statement in the app. If your report changes or drops a paragraph the user wrote in sections 1–4, that paragraph stays and your text becomes a suggestion the user decides on (suggested in the reply); do not send it again. A claim statement the user edited cannot be changed with claims.update: for a different statement add a new claim with replaces. '
      + 'Inside the app omit taskId: the server finds this conversation\'s task or creates it (then pass title; if the title is Korean also pass slug, a few English words for the file name). '
      + 'The main conversation of a project reports on a task that no conversation holds by passing its taskId every time. '
      + 'baseHash = v2.reportHash from task_read: needed to replace a section or list that already has content, or for claims.update; without it you can only fill empty sections and lists and add claims. A stale baseHash is refused only when the agent part changed; userChanged in the reply lists what the user changed meanwhile (plan, opinion, verdicts): read the task again. '
      + 'What goes inside the sections (the shape of 과정 per kind of work, search records, dropped evidence, topic exploration) is in rules part: "tasks". '
      + 'OLD FORMAT (kind proposal or result, with id and baseHash = hash): proposal = the completion criteria you propose → proposed; result = conclusion, endCheck, summary, evidence → result, the user\'s turn. You never set done: only the user approves.',
    inputSchema: z.object({
      project,
      taskId: z.string().optional().describe('Format 2: task id. Omit inside the app (this conversation\'s task)'),
      id: z.string().optional().describe('Old format: task id from task_list'),
      baseHash: z.string().optional().describe('Format 2: v2.reportHash from task_read (optional, see description). Old format: hash from task_read (required)'),
      kind: z.enum(['proposal', 'result']).optional().describe('Old format only. Omit for a format 2 task'),
      title: z.string().optional().describe('Format 2: task name, read only when the task is created (up to 80 characters)'),
      slug: z.string().max(60).optional().describe('Format 2: a few English words for the file name, read only when the task is created; pass it when the title is Korean'),
      plan: z.object({ goal: z.string(), endCondition: z.array(z.string()), plan: z.string() }).strict().optional().describe('Format 2: section 1 proposal, until the user confirms it (planBy none or agent); sending it again replaces your earlier proposal'),
      summary: z.string().optional().describe('Format 2: section 2 결론, the summary (Markdown). Old format result: section 요약과 결론. Mark unchecked readings as 추정'),
      process: z.string().optional().describe('Format 2: section 3 과정 (Markdown)'),
      issues: z.union([z.string(), z.array(z.object({ text: z.string(), impact: z.string().optional(), next: z.number().int().positive().optional() }))]).optional().describe('Format 2: section 4 미확인 · 남은 일 (Markdown string). Old format result: list of open issues'),
      claims: z.object({
        add: z.array(z.object({ statement: z.string(), evidence: z.array(evidence), condition: z.string().optional(), negative: z.boolean().optional(), question: z.string().optional(), replaces: claimId.optional(), ...extra }).strict()).optional(),
        update: z.array(z.object({ id: claimId, statement: z.string().optional(), evidence: z.array(evidence).optional(), condition: z.string().optional(), negative: z.boolean().optional(), question: z.string().optional(), ...extra }).strict()).optional(),
      }).strict().optional().describe('Format 2: claims to add or update'),
      next: z.array(z.object({ task: z.string(), endCondition: z.string().optional(), near: z.string().optional(), gap: z.string().optional(), rests: z.array(claimId).optional(), first: z.string().optional() }).strict()).optional().describe('Proposed next tasks; the user starts them in the app. near, gap, rests, first: format 2 topic candidates'),
      outputs: z.array(z.string()).optional().describe('Files, data folders, commits or output ids the work made'),
      types: z.array(z.enum(C.TASK_TYPES)).optional().describe('Format 2: what kind of work this is, as a proposal: explore (find out what is there), verify (does a statement hold), explain (why it happens), improve (make something better). The first one decides when the task can end. Refused once the user has set them (typesBy: user)'),
      endCondition: z.array(z.string()).optional().describe('Old format proposal: the completion criteria, one per item'),
      reason: z.string().optional().describe('Old format proposal: why these criteria'),
      conclusion: z.string().optional().describe('Old format result: one sentence, shown on the card and at the top of the report'),
      endCheck: z.enum(['pass', 'fail', 'unknown']).optional().describe('Old format result: did it meet the done condition'),
      evidence: z.string().optional().describe('Old format result: section 근거 (Markdown): method, key figures, outputs'),
      ask: z.array(z.union([z.string(), z.object({ q: z.string(), options: z.array(z.string()) })])).max(3).optional().describe('Old format result: up to 3 questions the user decides; a string is yes/no'),
      checkMachine: z.string().optional().describe('Old format result: machine checks you ran and their outcome, one line'),
    }).strict(),
    annotations: overwrites,
  }, async ({ project: rid, id, kind, ...rest }) => {
    if (!kind) {
      const old = (['endCondition', 'reason', 'conclusion', 'endCheck', 'evidence', 'ask', 'checkMachine'] as const).filter((k) => rest[k] !== undefined)
      if (old.length) return fail(`Without kind this is a format 2 report, which has no ${old.join(', ')}. Use summary, process, issues, claims, next, outputs (and plan for section 1), or pass kind for an old-format task.`)
      if (typeof rest.issues === 'object') return fail('Format 2: issues is one Markdown string (section 4), not a list.')
      const taskId = rest.taskId ?? id
      const payload = { ...pick(rest, ['baseHash', 'title', 'slug', 'plan', 'summary', 'process', 'issues', 'claims', 'next', 'outputs', 'types']), ...(taskId ? { taskId } : {}), ...(taskChat ? { chat: taskChat } : {}) }
      const r = await write(`/api/researches/${enc(rid)}/task-reports`, payload)
      if (!r.ok) return r.error
      const done = C.Report2Reply.parse(r.body)
      return text(`Reported on ${done.taskId}.${done.claimIds.length ? ` New claims: ${done.claimIds.join(', ')}.` : ''} reportHash: ${done.hash}.${done.userChanged ? ` The user changed ${done.userChanged.join(', ')} since you read it: task_read again.` : ''}${done.suggested ? ` ${done.suggested} ${done.suggested === 1 ? 'place was' : 'places were'} written by the user: kept as is, and your text is a suggestion the user decides on. Do not send it again.` : ''}${branchNote(done.otherBranch)}${screenNote(rid, done.taskId)}`)
    }
    const taskId = id ?? rest.taskId
    if (!taskId || !rest.baseHash) return fail('kind (old format) needs id and baseHash.')
    if (kind === 'proposal' && !rest.endCondition?.length) return fail('kind proposal needs endCondition.')
    if (kind === 'result' && (!rest.conclusion || !rest.endCheck || !rest.summary || !rest.evidence)) return fail('kind result needs conclusion, endCheck, summary and evidence.')
    if (typeof rest.issues === 'string') return fail('Old format: issues is a list of { text, impact?, next? }.')
    const payload = kind === 'proposal'
      ? { kind, baseHash: rest.baseHash, endCondition: rest.endCondition, ...(rest.reason && { reason: rest.reason }) }
      : { kind, ...pick(rest, ['baseHash', 'conclusion', 'endCheck', 'summary', 'evidence', 'ask', 'issues', 'outputs', 'checkMachine']), ...(rest.next && { next: rest.next.map((n) => pick(n, ['task', 'endCondition'])) }) }
    const r = await write(`/api/researches/${enc(rid)}/tasks/${enc(taskId)}/report`, payload)
    if (!r.ok) return r.error
    const t = taskOf(r.body)
    const { otherBranch } = C.Report2Reply.pick({ otherBranch: true }).strip().parse(r.body)
    return text(`Reported. The task is now ${t.state}${t.state === 'result' || t.state === 'proposed' ? ' (the user\'s turn)' : ''}. Hash: ${t.hash}. Run agent:check-tasks only if you also edited task files directly.${branchNote(otherBranch)}${screenNote(rid, t.id)}`)
  })

  server.registerTool('task_run_add', {
    title: 'Record a run',
    description: 'Append one run record (a calculation, a formal check or a build) to a format 2 task: workbench/tasks/<id>.runs.jsonl, append-only. A claim cites it as evidence { kind: "run", ref: "R1" }. '
      + 'You pass cmd (the command that reruns it from the repository root, with seed and arguments), result (one line; over 1,000 characters is stored as a file under data-space/), out (files or output ids it made), and when needed in (input files), ext (outside code as address@40-character commit; a branch or tag is refused), compare (how a re-run should be compared: rtol · atol or a sentence), lean (output of a formal check; over 16 KiB is stored as a file). '
      + 'The server fills the run id (R1…), time, agent, conversation, commit and dirty (uncommitted code), the environment (OS, lock files) and the version or sha of each out. '
      + 'requestId is required: make one id per run (e.g. a UUID) and reuse it when you retry the same call; the same id with the same content returns the first run id, and with different content is refused. '
      + 'A wrong run is never erased: record the corrected run with supersedes. checks marks a re-run of another run ({ taskId, runId, result: match | mismatch | unable | no-criterion, criterion, diff }) and then taskId is required: match and mismatch need criterion (the comparison you used); a re-run with no criterion to compare by is no-criterion and needs diff. '
      + 'finding says what a calculation means for the claim, when it tests one: numeric none-found (needs coverage sample | whole and range) or counterexample (needs at); symbolic holds (needs assumes, [] if none), differs (needs at: a value where the sides differ) or undecided (the tool could not decide; a failed simplification is this, not differs). whole only when nothing in the range is left out: interval arithmetic, or every case checked exactly. None of these is a proof. '
      + 'kind says what the run is: calc (default), formal (a formal check) or build. The model is filled by the app; do not pass it. '
      + 'Inside the app omit taskId to use this conversation\'s task (created if missing: pass title, and slug when the title is Korean). Accepted on a task the user closed. Literature searches are not runs: write them in section 3.',
    inputSchema: z.object({
      project,
      taskId: z.string().optional().describe('Task id. Omit inside the app (this conversation\'s task). Required with checks and outside the app'),
      requestId: z.string().describe('Idempotency key: one per run, the same on a retry'),
      kind: z.enum(C.RUN_KINDS).optional().describe('calc (default), formal or build'),
      title: z.string().optional().describe('Task name, read only when the task is created'),
      slug: z.string().max(60).optional().describe('English words for the file name, read only when the task is created'),
      cmd: z.string().describe('Command that reruns it from the repository root, with seed and arguments'),
      result: z.string().describe('The result in one line (key figures)'),
      out: z.array(z.string()).optional().describe('Files it made (paths from the repository root) or output ids'),
      checks: z.object({ taskId: z.string(), runId: z.string(), result: z.enum(C.RUN_CHECK_RESULTS), criterion: z.string().optional(), diff: z.union([z.string(), z.number()]).optional() }).strict().optional().describe('This run re-ran another run: which one, the outcome, the criterion used and the actual difference'),
      in: z.array(z.string()).optional().describe('Input files (paths from the repository root)'),
      ext: z.array(z.string()).optional().describe('Outside code: address@40-character commit'),
      compare: z.union([z.object({ rtol: z.number().optional(), atol: z.number().optional() }).strict(), z.string()]).optional().describe('How a re-run of this run should be compared'),
      supersedes: z.string().optional().describe('Run id this run corrects'),
      lean: z.string().optional().describe('Output of a formal check (#check, #print axioms)'),
      finding: C.RunFinding.optional().describe('What a numeric or symbolic calculation found about the claim. tool = method and program, e.g. "NumPy, random states", "interval arithmetic (Arb)", "SymPy"'),
    }).strict(),
    annotations: appends,
  }, async ({ project: rid, ...body }) => {
    const r = await write(`/api/researches/${enc(rid)}/task-runs`, { ...body, ...(taskChat ? { chat: taskChat } : {}) })
    if (!r.ok) return r.error
    const done = C.RunReply.parse(r.body)
    return text(`${done.existing ? 'Already recorded' : 'Recorded'} run ${done.runId} on ${done.taskId}. Cite it in a claim as evidence { kind: "run", ref: "${done.runId}" }.`)
  })

  const attemptIds = {
    project,
    taskId: z.string().optional().describe('Task id. Omit inside the app (this conversation\'s task). Required outside the app'),
    requestId: z.string().describe('Idempotency key: one per record, the same on a retry'),
  }
  const attempt = async (rid: string, body: object) => {
    const r = await write(`/api/researches/${enc(rid)}/task-attempts`, { ...body, ...(taskChat ? { chat: taskChat } : {}) })
    return r.ok ? { done: AttemptReply.parse(r.body) } : { error: r.error }
  }
  server.registerTool('task_attempt_start', {
    title: 'Record the start of an attempt',
    description: 'Record one attempt of a format 2 task before you begin it: what you try, why, what you expect and which earlier attempts it rests on. Appended to workbench/tasks/<id>.attempts.jsonl; the research flow picture is drawn from it. '
      + 'An attempt is one try that can support or go against an expectation (a calculation series, a proof route, a literature question), not one command: log each command with task_run_add. '
      + 'why and expect can never be changed later, so write them before you see a result; leave expect out if you truly expect nothing. method is the short name of the approach; attempts of the same approach use exactly the same name. change is what differs from the attempt before. uses lists only attempts whose result you rely on here, not every earlier one. '
      + 'The server gives the id (A1…). The user can correct the title, method, change and uses: read them back with task_read. Refused on a closed task. Finish it with task_attempt_end.',
    inputSchema: z.object({
      ...attemptIds,
      title: z.string().max(200).describe('Short name of the attempt'),
      method: z.string().max(100).describe('Name of the approach it belongs to'),
      why: z.string().max(2000).describe('Why you try this now'),
      expect: z.string().max(2000).optional().describe('What you expect to see, stated so that a result can go against it'),
      change: z.string().max(1000).optional().describe('What differs from the attempt before'),
      uses: z.array(z.string()).optional().describe('Ids of earlier attempts whose result this one rests on, e.g. ["A1"]'),
      taskTitle: z.string().optional().describe('Task name, read only when the task is created'),
      slug: z.string().max(60).optional().describe('English words for the task file name, read only when the task is created'),
    }).strict(),
    annotations: appends,
  }, async ({ project: rid, ...body }) => {
    const { done, error } = await attempt(rid, { kind: 'start', ...body })
    if (!done) return error
    return text(`${done.existing ? 'Already recorded' : 'Started'} attempt ${done.attemptId} on ${done.taskId}. When it is over, call task_attempt_end with of: "${done.attemptId}".`)
  })
  server.registerTool('task_attempt_end', {
    title: 'Record the result of an attempt',
    description: 'Record how an attempt ended. outcome is about the expectation written at the start: support (the result agrees), against (it disagrees), unclear (it cannot decide) or stopped (you broke it off: say why in result). An attempt that went against the expectation is as useful as one that supports it: record it too. '
      + 'compare says how the result differs from what was expected, learned what to carry on. runs are run ids of this task (R1…), outputs are output ids. '
      + 'A result written wrong is sent again with correct: true (the earlier line stays in the file); something new you tried is a new attempt. Whether a claim holds is judged by the user, not here.',
    inputSchema: z.object({
      ...attemptIds,
      of: z.string().describe('Attempt id, e.g. A1'),
      outcome: z.enum(ATTEMPT_OUTCOMES),
      result: z.string().max(2000).describe('What came out, with the key figures'),
      compare: z.string().max(2000).optional().describe('The result against the expectation'),
      learned: z.string().max(2000).optional().describe('What the next attempt should know'),
      runs: z.array(z.string()).optional().describe('Run ids of this task'),
      outputs: z.array(z.string()).optional().describe('Output ids'),
      correct: z.boolean().optional().describe('true only to correct an end you already recorded'),
    }).strict(),
    annotations: appends,
  }, async ({ project: rid, ...body }) => {
    const { done, error } = await attempt(rid, { kind: 'end', ...body })
    if (!done) return error
    return text(`${done.existing ? 'Already recorded' : 'Recorded'} the end of attempt ${done.attemptId} on ${done.taskId}.`)
  })

  // 사용자가 화면에서 옮기기를 누른 대화에만 있다 (명세 113): 옮길 작업은 그때 고른 것뿐이다
  if (o.converts) server.registerTool('task_convert', {
    title: 'Convert an old-format task to format 2',
    description: 'Convert one of the old-format tasks the user picked for this conversation. The app moves all of its text into the five sections (task, done condition and avoid to 1; conclusion to 2; body and earlier verdicts to 3; issues to 4) and keeps the original at workbench/tasks/archive/<id>.md. It adds no claims and no verdicts: task_read it next, then task_report with taskId and claims.add. A task that is already format 2 is returned unchanged.',
    inputSchema: { project, taskId: z.string().describe('Id of a task the user picked (listed in the first message)') },
    annotations: appends,
  }, async ({ project: rid, taskId }) => {
    const r = await write(`/api/researches/${enc(rid)}/tasks/${enc(taskId)}/convert`, { chat: taskChat })
    if (!r.ok) return r.error
    const done = C.ConvertReply.parse(r.body)
    return text(`${done.taskId} is format 2.${done.archived ? ` Original: ${done.archived}.` : ''} It has ${done.task.v2?.claims.length ?? 0} claims. reportHash: ${done.task.v2?.reportHash ?? ''}. Read it with task_read, then add its claims with task_report.${screenNote(rid, done.taskId)}`)
  })

  // 증명 검토를 시켜 연 대화에만 있다 (명세 110): 무엇을 검토했는지는 앱이 연 때 적어 두었으므로 받지 않는다
  if (o.asked === 'review') server.registerTool('proof_review_add', {
    title: 'Report the proof review',
    description: 'Report the review the app asked this conversation for. result: objection (you found a step that is wrong or does not follow: say which step and why), no-objection (you checked every step and found none; this does not mean the statement is proved) or inconclusive (you could not decide: say what is missing). '
      + 'note is one line the user reads next to the claim. The app fills the claim, the text you reviewed, the time and the model. To correct your own report, send a new requestId with supersedes.',
    inputSchema: z.object({
      project,
      requestId: z.string().describe('Idempotency key: one per report, the same on a retry'),
      result: z.enum(C.REVIEW_RESULTS),
      note: z.string().max(1000).describe('One line: the step and the objection, what you checked, or what is missing'),
      supersedes: z.string().optional().describe('Id of your own earlier review that this one corrects'),
    }).strict(),
    annotations: appends,
  }, async ({ project: rid, ...body }) => {
    const r = await write(`/api/researches/${enc(rid)}/task-reviews`, { ...body, chat: taskChat })
    if (!r.ok) return r.error
    const done = C.RunReply.parse(r.body)
    return text(`${done.existing ? 'Already recorded' : 'Recorded'} review ${done.runId} on ${done.taskId}.`)
  })

  server.registerTool('task_checkpoint', {
    title: 'Set the current state of a delegated task',
    description: 'Overwrite the one-line current state of a task you are working on (old format: state working or paused; format 2: not closed, baseHash = hash or v2.reportHash): what just happened, where, and the next step, e.g. "L=24 done, eta 0.23 (data-space/x.csv); next L=32". Call it at milestones: a hypothesis confirmed or refuted, a blocker, a move from investigation to calculation. The user sees it on the task row and card without opening the conversation; a result report (task_report) replaces it. Read the task first (task_read): keep what the user wrote there if it still holds, and pass its hash.',
    inputSchema: {
      project,
      id: z.string().describe('Task id from task_list'),
      baseHash: z.string().describe('hash from task_read'),
      text: z.string().trim().min(1).max(300).describe('One line: what just happened, where, next step'),
    },
    annotations: writeOnce,
  }, async ({ project: rid, id, ...body }) => {
    const r = await write(`/api/researches/${enc(rid)}/tasks/${enc(id)}/checkpoint`, body)
    if (!r.ok) return r.error
    const t = taskOf(r.body)
    return text(`Checkpoint saved. Hash: ${t.hash}.`)
  })
}
