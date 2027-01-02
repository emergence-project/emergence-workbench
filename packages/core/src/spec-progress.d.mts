/** spec-progress.mjs의 타입. 설명은 그 파일에 있다 */
import type { Pressed, PressedOn, SpecDoc, SpecPr, SpecQuestion } from './spec-doc.mjs'

export interface ProgressRow {
  /** 단위 (「2b」). PR에 적지 않았으면 비어 있다 */
  units: string[]
  /** 명세에 적힌 단위의 짧은 이름 */
  name: string | null
  /** PR의 제목 */
  title: string | null
  pr: number | null
  /** PR 설명의 「변경」 칸 앞 세 줄(적지 않았으면 비어 있다). 기다림이면 명세가 그 단위에 적은 할 일 */
  did: string[]
  /** wait = 아직 PR이 없음, open = 구현 중, merged = 합침 */
  state: 'wait' | 'open' | 'merged'
}
/** turn = 구현하다 사용자의 답을 기다림 */
export type ProgressNow = Omit<ProgressRow, 'state'> & { state: ProgressRow['state'] | 'turn' }
export interface SpecJudgment {
  id: string
  /** 무엇이 부딪혔나 */
  text: string
  decided: string | null
  /** 근거 글의 링크 (명세 파일에서 본 상대 경로나 주소) */
  grounds: { name: string; to: string }[]
  /** 다르게 정한 말. 마지막 것이 지금의 판단이다. result = 맡은 대화가 공개해도 되는 한 문장으로 옮긴 것 */
  changed: { on: string; words: string; result?: string | undefined }[]
  /** 마지막 말이 앱에서 사용자가 적은 마지막 기록과 맞다. 아니면 누가 적었는지 모른다 */
  mine: boolean
}
export function prUnits(p: Pick<SpecPr, 'title' | 'body' | 'state' | 'files'>, file: string): string[]
export function nameStatus(text: string): { files: string[]; adds: string[] }
export function unitLine(line: string): { id: string; rest: string; pr: number | null } | null
export function linkSpecPrs<T extends SpecPr>(prs: readonly T[], files: readonly string[], texts?: ReadonlyMap<string, string>): T[]
export function writtenUnits(text: string, whole?: boolean): { id: string; name: string | null; plan: string | null; /** 그 줄에 적힌 PR */ prs: number[] }[]
export function prDid(body: string | undefined, max?: number): string[]
export function specProgress(text: string, o: { file: string; prs: readonly SpecPr[]; approvedOn?: string | null; left?: boolean }): ProgressRow[]
export function progressNow(rows: readonly ProgressRow[], o: { waiting: ReadonlySet<number | null>; asks: readonly { text: string; pr: number | null }[] }): ProgressNow[]
export function asksWhole(rows: readonly Pick<ProgressRow, 'units' | 'pr' | 'state'>[], asks: readonly { text: string; pr: number | null }[]): boolean
/** 사용자가 앱에서 적은 바꿈의 기록 모두: 판단의 번호 → 해시와 날짜, 옛것부터. null = 거둠 */
export type JudgedOn = Readonly<Record<string, readonly (Pressed | null)[]>>
export function specJudgments(text: string, judged?: JudgedOn): SpecJudgment[]
export function judgedIn(before: string, after: string, judged?: JudgedOn, undone?: boolean): Record<string, Pressed | null>
export function joinJudged(...all: readonly (PressedOn | JudgedOn)[]): JudgedOn
export function lostJudgments(text: string, judged: JudgedOn): string[]
export function sameChanges(a: string, b: string): boolean
export function judgedLines(file: string, judged: PressedOn): string[]
export const JUDGED_GREP: string
export function readJudged(messages: readonly string[]): (file: string) => JudgedOn
/** 다르게 정했을 때 공개 명세에 적는 말. 사용자의 말은 개인 저장소에 있다 (spec-talk.ts) */
export const JUDGE_SET: string
export function changeJudgment(text: string, id: string, day: string, words?: string): string | null
export function branchOnly(branchText: string, baseText: string | null, mainText: string): { questions: SpecQuestion[]; judgments: SpecJudgment[]; /** 그 브랜치가 바꾼 칸의 이름. null = 견주지 못함 */ changed: string[] | null }
export function branchAskId(file: string, from: string, id: string | null): string
/** 맡은 브랜치 하나: source.id를 from에 넣어 그 글을 연다 */
export interface SpecBranch { source: { id: string }; pr: number; questions: SpecQuestion[] }
export function branchAsks(spec: Pick<SpecDoc, 'file' | 'state' | 'archived' | 'design' | 'questions'>, branches: readonly SpecBranch[]): { id: string; q: SpecQuestion; from: string; pr: number }[]
