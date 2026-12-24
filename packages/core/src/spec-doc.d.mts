/** spec-doc.mjs의 타입. 설명은 그 파일에 있다 */
export type SpecState = (typeof SPEC_STATES)[number]
export type SpecMethod = '시험' | '그림' | '사용자 확인'

/** 상태를 정하는 데 쓰는 PR 하나 */
export interface SpecPr {
  number: number
  branch: string
  state: 'open' | 'merged'
  /** 고친 파일 (저장소 기준) */
  files: string[]
  title?: string
  /** PR 설명 (열린 PR만): `명세:` 줄을 읽는다 */
  body?: string
  /** 이 PR이 가리키는 명세 파일 (linkSpecPrs가 채운다) */
  specs?: string[]
  /** 설명의 `명세:` 줄이 가리키는 명세 (linkSpecPrs가 채운다) */
  claim?: string
  /** 합친 날 (YYYY-MM-DD로 시작) */
  date?: string
  /** false = 다른 계정이나 fork의 PR: 상태와 맡은 에이전트에 쓰지 않는다 */
  trusted?: boolean
}
export interface SpecCondition {
  id: string
  text: string
  methods: SpecMethod[]
  /** 줄에 [x]가 있다 (근거가 없으면 세지 않는다: done을 본다) */
  checked: boolean
  evidence: string | null
  /** 만들지 않은 다른 에이전트의 확인 */
  review: { ok: boolean; text: string } | null
  /** 사용자가 확인한 날 */
  confirmed: string | null
  /** 사용자가 「아님」으로 답한 말 */
  rejected: string | null
  user: boolean
  built: boolean
  reviewed: boolean
  /** 막대에 세는 줄 */
  done: boolean
}
/** 사용자가 답할 물음. options의 첫째가 추천이다 */
export interface SpecQuestion { id: string | null; text: string; answer: string | null; background: string | null; options: { name: string; text: string | null }[] }
export interface SpecAgent { pr: number; branch: string; where: 'app' | 'outside'; /** 앱 고치기 대화 id의 뒤 8자 */ chat: string | null; name: string | null }
export interface SpecDoc {
  file: string
  kind: 'spec' | 'goal'
  archived: boolean
  number: number | null
  title: string
  short: string | null
  /** 영역 하나에서 셋 (첫째가 주된 영역). 이름의 정본은 docs/about/index.yaml */
  area: string[]
  /** 상위 목표의 파일 이름 (.md 없이). 없으면 null */
  goal: string | null
  summary: string | null
  /** 「설계 참고」는 상태가 없다 */
  state: SpecState | null
  design: boolean
  approved: boolean
  approvedOn: string | null
  changedSections: string[]
  end: { date: string | null; word: string | null; text: string } | null
  moved: { date: string; left: string[] } | null
  conditions: { list: SpecCondition[]; total: number; done: number; unnumbered: number; countable: boolean }
  brief: { change: string | null; decide: string | null; risk: string | null; check: string | null } | null
  questions: SpecQuestion[]
  checks: { id: string; text: string; rejected: string | null }[]
  paths: string[]
  prs: number[]
  agents: SpecAgent[]
}

export const SPEC_STATES: readonly ['작성 중', '승인 기다림', '승인함', '진행 중', '확인 기다림', '완료']
export const WRITTEN_STATES: readonly SpecState[]
export const APPROVED_SECTIONS: readonly string[]
export const NO_GOAL: '없음'
export function specFrontMatter(text: string): { fields: Record<string, string>; body: string }
export function specSection(body: string, name: string): string | null
export function specApproval(text: string, updated?: string | null): { approved: boolean; date: string | null }
export function firstHeading(body: string): string | null
export function questionLines(text: string): SpecQuestion[]
export function goalId(v: string | null | undefined): string | null
export function branchAgent(branch: string): Pick<SpecAgent, 'where' | 'chat' | 'name'>
/** PR 하나가 맡은 명세와 단위 (예: 「PR 4」). 단위를 적지 않은 줄도 읽는다 */
export interface SpecLink { spec: string; unit?: string }
export const SPEC_PATH: RegExp
export const SPEC_UNIT_MAX: 80
export function specLinkOf(body: string): SpecLink | undefined
export function sameSpec(a: string, b: string): boolean
export function linkSpecPrs<T extends SpecPr>(prs: readonly T[], files: readonly string[]): T[]
export function specPrs<T extends SpecPr>(file: string, prs: readonly T[], approvedOn?: string | null): T[]
export function changedAfterApproval(approvedText: string, text: string): string[]
export function readSpecDoc(text: string, o: { file: string; prs?: readonly SpecPr[]; approvedText?: string | null; updated?: string | null }): SpecDoc
