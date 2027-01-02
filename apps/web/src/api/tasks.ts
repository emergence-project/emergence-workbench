// ---------- 맡긴 일 (작업 탭, 10/7): workbench/tasks/*.md, 서버 tasks.ts. 형식은 docs/agent-delegated-work.md ----------
import type { FileLastChange } from '@rw/core/contract/history'
import type { ClaimLinkStates, ClaimNotes, NotePut, NoteSections, PutAgainBody, PutInNoteBody } from '@rw/core/contract/claimNotes'
import type { TaskAttempts } from '@rw/core/contract/taskAttempts'
import { enc, json, req, send } from './http'

// 타입은 서버와 같은 계약에서 (packages/core/src/contract/tasks.ts). 타입만 가져와 번들에 zod가 들어가지 않는다
import type { AnswerBody, ClaimKept, CloseBody, JudgeBody, KeepClaimBody, NewTaskBody, NextBody, PlanBody, PlanReply, RunCheckBody, ConvertStart, ReviewStart, RunCheckStarted, SectionBody, StatementBody, TaskCreated, TaskMarks, TaskNextDone, TaskOne, TaskRuns, TaskScan, TitleBody, VerdictBody, VerdictReply } from '@rw/core/contract/tasks'
export type { Task, TaskAnswer, TaskAsk, TaskDiagnostic, TaskIssue, TaskJudgment, TaskNext, TaskScan, TaskState, Verdict } from '@rw/core/contract/tasks'
export type NewTask = NewTaskBody

/** 규칙 문서 경로 (서버가 목록·맡기기 응답에 함께 준다; 맥에서는 ~/…/research-workspace/docs/agent-delegated-work.md) */
export const taskRules = { doc: 'research-workspace/docs/agent-delegated-work.md' }
const keepRules = <T extends { rules?: string }>(r: T): T => { if (r.rules) taskRules.doc = r.rules; return r }

export function tasksApi(rid: string) {
  const base = `/api/researches/${enc(rid)}/tasks`
  const one = (id: string) => `${base}/${enc(id)}`
  const scan = () => req(base).then((r) => json<TaskScan>(r)).then(keepRules)
  return {
    scan,
    list: () => scan().then((r) => r.tasks),
    get: (id: string) => req(one(id)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    create: (input: NewTask) => req(base, send('POST', input)).then((r) => json<TaskCreated>(r)).then(keepRules).then((r) => r.task),
    judge: (id: string, body: JudgeBody) =>
      req(`${one(id)}/judge`, send('POST', body)).then((r) => json<TaskOne>(r)),
    answer: (id: string, body: AnswerBody) =>
      req(`${one(id)}/answer`, send('POST', body)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    /** 보고서 정보 칸의 고친 때: 작업 파일의 마지막 커밋과 커밋 전 고침 (11/30 8e) */
    lastChange: (id: string) => req(`${one(id)}/last`).then((r) => json<FileLastChange>(r)),
    next: (id: string, body: NextBody) =>
      req(`${one(id)}/next`, send('POST', body)).then((r) => json<TaskNextDone>(r)),
    // ---- 형식 2 (명세 107). baseHash는 읽은 reportHash, 판정의 seen은 화면이 본 지문(marks) ----
    runs: (id: string) => req(`${one(id)}/runs`).then((r) => json<TaskRuns>(r)),
    /** 시도 기록 (명세 180). 기록이 없는 작업은 빈 목록이다 */
    attempts: (id: string) => req(`${one(id)}/attempts`).then((r) => json<TaskAttempts>(r)),
    marks: (id: string) => req(`${one(id)}/marks`).then((r) => json<TaskMarks>(r)),
    verdict: (id: string, claim: string, body: VerdictBody) => req(`${one(id)}/claims/${enc(claim)}/verdict`, send('POST', body)).then((r) => json<VerdictReply>(r)),
    sendOpinions: (id: string) => req(`${one(id)}/send-opinions`, send('POST', {})).then((r) => json<VerdictReply>(r)),
    /** text가 없으면 「계획 승인」, start면 「승인하고 시작」. text만 보내면 승인 상태는 그대로고, approve를 함께 보내면 「저장하고 승인」 */
    plan: (id: string, body: PlanBody) => req(`${one(id)}/plan`, send('PUT', body)).then((r) => json<PlanReply>(r)),
    /** 2–4절. was = 고치기 시작할 때 본 그 절의 글 */
    section: (id: string, body: SectionBody) => req(`${one(id)}/section`, send('PUT', body)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    /** 주장의 문장 */
    statement: (id: string, claim: string, body: StatementBody) => req(`${one(id)}/claims/${enc(claim)}/statement`, send('PUT', body)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    opinion: (id: string, body: { text: string; baseHash: string }) => req(`${one(id)}/opinion`, send('PUT', body)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    endConfirm: (id: string, baseHash: string) => req(`${one(id)}/end-confirm`, send('POST', { baseHash })).then((r) => json<TaskOne>(r)).then((r) => r.task),
    /** 완료 조건 확인 취소 */
    endCancel: (id: string) => req(`${one(id)}/end-confirm`, send('DELETE', {})).then((r) => json<TaskOne>(r)).then((r) => r.task),
    /** 제목 고치기. was = 고치기 시작할 때 본 제목 */
    title: (id: string, body: TitleBody) => req(`${one(id)}/title`, send('PUT', body)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    /** 독립 검산을 새 대화에 맡긴다 (명세 110) */
    checkRun: (id: string, run: string, body: RunCheckBody) => req(`${one(id)}/runs/${enc(run)}/check`, send('POST', body)).then((r) => json<RunCheckStarted>(r)),
    /** 증명 검토를 새 대화에 맡긴다 (명세 110) */
    review: (id: string, body: ReviewStart) => req(`${one(id)}/review`, send('POST', body)).then((r) => json<RunCheckStarted>(r)),
    /** 옛 형식 작업 옮기기를 새 대화 하나에 맡긴다 (명세 113) */
    convert: (body: ConvertStart) => req(`/api/researches/${enc(rid)}/task-converts`, send('POST', body)).then((r) => json<RunCheckStarted>(r)),
    /** 주장으로 남기기 (C7): 대화의 답에서 고른 문장을 그 대화의 작업에 */
    keepClaim: (body: KeepClaimBody) => req(`/api/researches/${enc(rid)}/claims-from-chat`, send('POST', body)).then((r) => json<ClaimKept>(r)),
    /** 노트에 반영 (명세 109): 이 작업의 주장이 든 노트 · 넣기 · 다시 반영, 노트의 절과 출처 링크의 상태 */
    notes: (id: string) => req(`${one(id)}/notes`).then((r) => json<ClaimNotes>(r)).then((r) => r.notes),
    toNote: (id: string, body: PutInNoteBody) => req(`${one(id)}/to-note`, send('POST', body)).then((r) => json<NotePut>(r)),
    toNoteAgain: (id: string, body: PutAgainBody) => req(`${one(id)}/to-note-again`, send('POST', body)).then((r) => json<NotePut>(r)),
    noteSections: (file: string) => req(`/api/researches/${enc(rid)}/note-sections?file=${enc(file)}`).then((r) => json<NoteSections>(r)),
    noteClaims: (file: string) => req(`/api/researches/${enc(rid)}/note-claims?file=${enc(file)}`).then((r) => json<ClaimLinkStates>(r)).then((r) => r.links),
    close: (id: string, body: CloseBody) => req(`${one(id)}/close`, send('POST', body)).then((r) => json<TaskOne>(r)).then((r) => r.task),
    reopen: (id: string) => req(`${one(id)}/reopen`, send('POST', {})).then((r) => json<TaskOne>(r)).then((r) => r.task),
  }
}
