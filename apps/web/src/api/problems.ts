// ---------- 흐름: 질문 › 주장 › 시도 (11/11 · 11/13): workbench/problems/<id>/, 서버 problems.ts. 읽기만 한다 (명세 113). 형식은 docs/repo-format.md §16 ----------
import { enc, json, req } from './http'
import type { FlowExceptionList, ProblemList, ProblemOne } from '@rw/core/contract/problems'
export type { Attempt, AttemptState, Claim, ClaimSide, DirectionReport, FlowAnswer, FlowException, Problem as ProblemDoc, ProblemList, ProblemRow, ProblemState, ProblemStop } from '@rw/core/contract/problems'

export const problemsApi = (rid: string) => {
  const base = `/api/researches/${enc(rid)}/problems`
  const one = (r: Response) => json<ProblemOne>(r).then((x) => x.problem)
  return {
    list: () => req(base).then((r) => json<ProblemList>(r)),
    get: (id: string) => req(`${base}/${enc(id)}`).then(one),
    /** 예외 기록: 규칙대로 되지 않은 일 (새것부터) */
    exceptions: () => req(`/api/researches/${enc(rid)}/problem-exceptions`).then((r) => json<FlowExceptionList>(r)).then((x) => x.exceptions),
  }
}
