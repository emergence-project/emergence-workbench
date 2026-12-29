// 맡긴 명세 (명세 137 PR 2): 사용자가 차례대로 고른 명세의 조각을 앱이 하나씩 맡기고, 끝나면 한 장으로 보고한다
import { z } from 'zod'
import { SPEC_PATH } from './agentWork.js'

const at = z.string()
/** 명세의 조각 하나. unit = 명세에 적힌 이름 (PR 4)이나, 못 미친 완료 조건을 고치는 조각 (조건 수정 1) */
export const EntrustUnit = z.object({ spec: z.string(), unit: z.string(), name: z.string().nullable() }).strict()

/** 고른 명세 한 줄. 차례는 목록의 차례다 */
export const EntrustRow = z.object({
  path: z.string(),
  title: z.string(),
  /** ready = 지금 맡길 수 있음, wait = 앞의 일이나 완료 조건의 확인이 끝나면, stop = 사용자가 할 것이 있어 이번에는 맡기지 않음, done = 남은 조각이 없음 (why = 확인을 마치지 못한 이유) */
  state: z.enum(['ready', 'wait', 'stop', 'done']),
  /** 다음 조각. 없으면 null */
  next: EntrustUnit.nullable(),
  /** ready가 아닌 이유 */
  why: z.string().nullable(),
  /** 사용자가 하면 이번에 이어 간다: merge = PR의 합치기, answer = 「정할 것」의 답이나 다시 승인 */
  turn: z.enum(['merge', 'answer']).optional(),
  /** 사용자가 멈추지 않으면 이번에 차례로 열릴 조각들. state가 stop이고 turn이 없으면 비어 있다 */
  open: z.array(EntrustUnit.pick({ unit: true, name: true })),
  /** 아직 PR이 없는 조각의 수 */
  left: z.number().int(),
  /** 「건드릴 영역」 가운데 고위험 파일. 어느 조각이 고치는지는 명세에 적혀 있지 않다 */
  risk: z.array(z.string()),
  /** 어느 조각인지 적지 않은 PR: 남은 조각의 수가 틀릴 수 있다 */
  loose: z.array(z.number().int()),
  /** 고른 다른 명세와 함께 고치는 파일 */
  overlaps: z.array(z.object({ path: z.string(), title: z.string(), files: z.array(z.string()) }).strict()),
}).strict()

/** 남긴 조각. merge = 다 만들었고 합치기만 남음, stuck = 막힘, user = 사용자가 멈췄거나 보관함 */
export const EntrustLeft = EntrustUnit.extend({ chat: z.string().nullable(), pr: z.number().int().nullable(), why: z.string(), kind: z.enum(['merge', 'stuck', 'user']), at }).strict()
/** 조각이 모두 합쳐진 명세의 완료 조건. 만들지 않은 다른 에이전트가 확인한 결과다 (명세 133 PR 2c) */
export const EntrustCheck = z.object({
  spec: z.string(),
  /** done = 모두 맞음, user = 사용자 확인만 남음, wait = 확인하거나 고치는 중, left = 못 미쳤거나 확인하지 못한 채 남김 */
  state: z.enum(['done', 'user', 'wait', 'left']),
  /** 맞음의 수 */
  ok: z.number().int(),
  /** 못 미침 */
  short: z.array(z.object({ id: z.string(), why: z.string() }).strict()),
  /** 확인 전 (조건의 번호): 확인이 끝나지 않았거나 실패했다. 이유는 why */
  unread: z.array(z.string()),
  /** 확인 못 함: 다른 에이전트가 이유와 함께 사용자에게 넘긴 조건. user에도 센다 */
  unsure: z.array(z.object({ id: z.string(), why: z.string() }).strict()).default([]),
  /** 사용자가 확인할 것의 수 */
  user: z.number().int(),
  why: z.string().nullable(),
}).strict()
/** 맡긴 명세가 채우려는 목표의 조건 (명세 143 PR 3). 만들지 않은 다른 에이전트가 명세를 모두 한 뒤에 본 결과다 */
export const EntrustGoal = z.object({
  path: z.string(), title: z.string(),
  /** wait = 보는 중, done = 다 봄, failed = 보지 못함 (이유는 why) */
  state: z.enum(['wait', 'done', 'failed']), why: z.string().nullable(),
  /** 확인한 대화 */
  chat: z.string().nullable(),
  /** met = 채워짐, short = 모자람, unsure = 확인 못 함(사용자가 확인), none = 아직 보지 않음. why = 근거나 이유 */
  conditions: z.array(z.object({ id: z.string(), text: z.string(), result: z.enum(['met', 'short', 'unsure', 'none']), why: z.string() }).strict()),
  /** 조건에 없어 하지 않은 생각 */
  next: z.array(z.string()),
}).strict()
export const EntrustRun = z.object({
  from: at,
  /** 시작할 때 고른 끝나는 때 「시각까지」: 지나면 새 조각을 열지 않는다. 없으면 「모두 마치면」 */
  until: at.optional(),
  merged: z.array(EntrustUnit.extend({ chat: z.string().nullable(), pr: z.number().int(), sha: z.string(), at }).strict()),
  left: z.array(EntrustLeft),
  checked: z.array(EntrustCheck).default([]),
  goals: z.array(EntrustGoal).default([]),
  /** 에이전트가 스스로 정한 것 (명세의 「판단」) */
  judged: z.array(z.object({ spec: z.string(), id: z.string(), text: z.string(), decided: z.string().nullable() }).strict()),
  /** 멈춘 때와 이은 때. to가 없으면 아직 멈춰 있다 */
  pauses: z.array(z.object({ from: at, to: at.optional(), why: z.string() }).strict()),
  /** 계정마다 쓴 한도 (%). 5시간 한도는 도는 동안 다시 차므로 to가 from보다 작을 수 있다 */
  usage: z.array(z.object({ id: z.string(), name: z.string(), from: z.number(), to: z.number() }).strict()),
}).strict()
/** 끝난 뒤의 보고 한 장 */
export const EntrustReport = EntrustRun.extend({ to: at, why: z.string(), read: z.boolean() }).strict()

/** 목표의 보고. merged = 그 목표를 채우려고 이번에 합친 조각의 수 */
export const EntrustGoalReport = EntrustGoal.extend({ from: at, to: at, merged: z.number().int() }).strict()

export const EntrustState = z.object({
  list: z.array(EntrustRow),
  /** 도는 중이면 지금까지의 보고와 같은 칸. now = 하고 있는 조각, hold = 새 조각을 열지 않고 있는 이유 */
  run: EntrustRun.extend({ now: EntrustUnit.extend({ chat: z.string(), pr: z.number().int().nullable() }).strict().nullable(), hold: z.string().nullable() }).strict().nullable(),
  report: EntrustReport.nullable(),
  /** 목표마다의 마지막 보고: 그 목표의 쪽에 남는다. to가 report.to와 같으면 그 보고의 것이다 */
  goals: z.array(EntrustGoalReport).default([]),
}).strict()

/** 내 차례에 보일 것. at = 아직 읽지 않은 보고가 끝난 때, wait = 사용자가 PR을 합치기를 기다리며 멈춘 때와 이유 */
export const EntrustUnread = z.object({ at: at.nullable(), wait: z.object({ at, why: z.string() }).strict().nullable() }).strict()
/** 고른 명세를 차례대로. 통째로 보낸다 */
export const EntrustListBody = z.object({ list: z.array(z.string().max(300).regex(SPEC_PATH)).max(50) }).strict()
/** start = 시작 (until = 끝나는 때 「시각까지」, 없으면 「모두 마치면」), stop = 모두 멈추기, read = 보고를 읽음 */
export const EntrustActBody = z.object({ act: z.enum(['start', 'stop', 'read']), until: z.string().datetime().optional() }).strict()

export type EntrustUnit = z.infer<typeof EntrustUnit>
export type EntrustRow = z.infer<typeof EntrustRow>
export type EntrustLeft = z.infer<typeof EntrustLeft>
export type EntrustCheck = z.infer<typeof EntrustCheck>
export type EntrustGoal = z.infer<typeof EntrustGoal>
export type EntrustGoalReport = z.infer<typeof EntrustGoalReport>
export type EntrustRun = z.infer<typeof EntrustRun>
export type EntrustReport = z.infer<typeof EntrustReport>
export type EntrustUnread = z.infer<typeof EntrustUnread>
export type EntrustState = z.infer<typeof EntrustState>
