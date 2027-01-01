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
  /** 합친 PR이 새로 더한 파일. git 기록에서 읽는다 (nameStatus) */
  adds?: string[]
  title?: string
  /** 열린 PR은 설명(`명세:` 줄을 읽는다), 합친 PR은 커밋의 글에서 명세를 말하는 줄 (specLines) */
  body?: string
  /** 한 일: 설명의 「변경」 칸 앞 세 줄 (prDid) */
  did?: string[]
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
  /** 만들지 않은 다른 에이전트의 확인. claimed = 글에 「맞음」이 적혀 있지만 앱이 연 확인 대화의 기록이 없거나, 그 뒤 조건의 글이 바뀌었다: 세지 않는다 (ok는 거짓) */
  review: { ok: boolean; text: string; claimed?: true } | null
  /** 사용자가 앱에서 확인한 날 */
  confirmed: string | null
  /** 글에 `확인함:`이 적혀 있지만 앱에서 누른 기록이 없거나, 누른 뒤 조건의 글이 바뀌었다: 세지 않는다 */
  claimed: string | null
  /** 사용자가 「아님」으로 답한 말 */
  rejected: string | null
  /** 해 볼 것과 맞는 모습. to = 해 볼 화면의 주소, draft = 승인한 뒤 에이전트가 적은 초안 */
  how: { text: string; to: string | null; draft: boolean } | null
  /** 조건의 글의 해시: 화면에 보인 조건과 같은 조건인지 본다 */
  sum: string
  user: boolean
  built: boolean
  reviewed: boolean
  /** 앱의 기록에 「확인 못 함」으로 남은 조건: 글의 `확인:` 줄과 상관없이 사용자가 확인한다. 값은 이 글 그대로의 기록(heldKey): 앱의 새 결과가 이것만 지운다 */
  held?: string[]
  /** 기록만 있고 글에서 없어진 조건 */
  gone?: true
  /** 막대에 세는 줄 */
  done: boolean
}
/** 사용자가 답할 물음. options의 첫째가 추천이다 */
export interface SpecQuestion { id: string | null; text: string; answer: string | null; background: string | null; options: AskOption[]; /** 여럿을 함께 고르는 물음 */ multi?: boolean | undefined; /** 여럿을 고르는 물음의 추천: 선택지의 이름들 */ recommended?: string[] | undefined; /** 원문을 개인 저장소에 둔 물음 (spec-talk.ts) */ talk?: true | undefined }
/** 토의를 개인 저장소에 둔 물음이 답을 받기 전의 말 */
export const TALK_WAIT: string
export const TALK_SET: string
export const TALK_FROM: string
/** 선택지 하나. 장점 · 단점 · 영향은 글에 적힌 것만 있다 */
export interface AskOption { name: string; text: string | null; pros?: string | undefined; cons?: string | undefined; effect?: string | undefined }
export interface SpecAgent { pr: number; branch: string; where: 'app' | 'outside'; /** 앱 고치기 대화 id의 뒤 8자 */ chat: string | null; name: string | null }
export interface SpecDoc {
  file: string
  /** 앱의 기록을 읽지 못했다: 확인을 세지 않았고, 완료로 보지 않는다 */
  unread?: true
  kind: 'spec' | 'goal'
  archived: boolean
  number: number | null
  title: string
  short: string | null
  /** 영역 하나에서 셋 (첫째가 주된 영역). 이름의 정본은 docs/about/index.yaml */
  area: string[]
  /** 상위 목표의 파일 이름 (.md 없이). 없으면 null */
  goal: string | null
  /** 상위 목표의 조건 가운데 이 명세가 채우는 것 (머리말 `meets: G1, G3`) */
  meets: string[]
  summary: string | null
  /** 「설계 참고」는 상태가 없다 */
  state: SpecState | null
  design: boolean
  approved: boolean
  approvedOn: string | null
  changedSections: string[]
  /** 에이전트가 승인을 청했다 (머리말 status). 견주기 전이면 state는 아직 「작성 중」이다 */
  asks: boolean
  /** 다른 에이전트가 견준 결과. stale = 견준 뒤 글이 바뀌었다 */
  compare: { date: string; commit: string; ok: boolean; text: string; stale: boolean } | null
  /** 승인을 청하기 전에 채울 것: 「승인할 내용」에 없는 칸, 줄이 넘으면(새 양식 스물, 옛 명세 열) 'long'. 목표는 비어 있는 배경 · 이유의 칸 (goal-parts.mjs) */
  gaps: string[]
  end: { date: string | null; word: string | null; text: string } | null
  moved: { date: string; left: string[] } | null
  conditions: { list: SpecCondition[]; total: number; done: number; unnumbered: number; countable: boolean }
  brief: { change: string | null; decide: string | null; risk: string | null; check: string | null } | null
  questions: SpecQuestion[]
  /** 지금 사용자가 확인할 것 */
  checks: { id: string; text: string }[]
  paths: string[]
  prs: number[]
  agents: SpecAgent[]
}

export const SPEC_STATES: readonly ['작성 중', '승인 기다림', '승인함', '진행 중', '확인 기다림', '완료']
export const WRITTEN_STATES: readonly SpecState[]
export const APPROVED_SECTIONS: readonly string[]
/** 명세의 열두 칸과 차례. 앞의 BRIEF_COUNT개가 「승인할 내용」이다 */
export declare const REPORT_PARTS: readonly ['목표', '배경', '변경', '정할 것', '위험', '확인할 것', '작업 계획', '완료 조건', '하지 않을 것', '건드릴 영역', '참고', '승인']
export declare const BRIEF_COUNT: number
/** 새 양식의 글인가: 맨 먼저 나오는 칸의 머리가 `## 3. 변경`처럼 정한 번호와 이름의 제목이다. lines = seenLines(본문) */
export function isReport(lines: readonly string[]): boolean
export function reportRanges(lines: readonly string[], name: string | readonly string[]): [number, number][]
export function approvalHead(lines: readonly string[]): RegExp
/** 「승인」 칸에서 건너뛰는, 괄호로만 된 설명 줄인가 */
export function approvalNote(line: string): boolean
export const NO_GOAL: '없음'
export const GOAL_PARTS_FROM: string
export function goalGaps(text: string, name: string): string[]
export function goalEndGaps(text: string): string[]
export function specFrontMatter(text: string): { fields: Record<string, string>; body: string }
export function specSection(body: string, name: string): string | null
export function specApproval(text: string, updated?: string | null): { approved: boolean; date: string | null }
export function approvalLine(text: string): string
export function approvalCommit(text: string): string | null
export function approvalSum(text: string): string | null
export function approvalMarks(text: string): string
export function approvedParts(text: string): string[]
export function specCompare(text: string): { date: string; commit: string; /** 견준 글의 해시 (comparedSum). 옛 줄에는 없다 */ sum: string | null; ok: boolean; text: string } | null
export function comparedSum(text: string): string
export function sumOf(words: string): string
export function sameCompared(a: string, b: string): boolean
export function unfenced(body: string): string[]
/** 줄마다의 종류. comment = 줄머리에서 시작해 줄 끝에서 닫힌 주석, part = 닫은 줄에 글이 더 있는 여러 줄 주석의 앞 줄들 */
export function lineKinds(body: string): ('text' | 'code' | 'fence' | 'comment' | 'part')[]
/** 칸 · 조건 · 승인을 찾는 줄들: 새 양식에서는 코드 상자와 주석의 줄이 빈 줄이다 */
export function seenLines(body: string): string[]
export function firstHeading(body: string): string | null
export function questionLines(text: string, talks?: boolean): SpecQuestion[]
/** 새 양식의 「승인할 내용」의 줄 수 한도 */
export const REPORT_LINES: number
/** 새 양식의 「승인할 내용」에서 화면에 보이는 글: 빈 칸의 이름들과 줄 수. 옛 양식이면 null */
export function briefShown(body: string): { empty: string[]; lines: number } | null
export function goalId(v: string | null | undefined): string | null
export function branchAgent(branch: string): Pick<SpecAgent, 'where' | 'chat' | 'name'>
/** PR 하나가 맡은 명세와 단위 (예: 「PR 4」). 단위를 적지 않은 줄도 읽는다 */
export interface SpecLink { spec: string; unit?: string }
export const SPEC_PATH: RegExp
export const SPEC_UNIT_MAX: 80
export function specLinkOf(body: string): SpecLink | undefined
export function sameSpec(a: string, b: string): boolean
export function specLines(body: string): string
export function specPrs<T extends SpecPr>(file: string, prs: readonly T[], approvedOn?: string | null): T[]
/** 사용자가 앱에서 누른 확인 하나. null = 거둠 */
export interface Pressed { sum: string; date: string }
/** 조건의 번호 → 누른 확인, okKey(번호) → 앱이 연 확인 대화의 「맞음」, heldKey(번호, 해시) → 「확인 못 함」으로 남은 기록. via = 이제 없는 경로에서 이어받은 기록이고 was는 그 경로다 (specHistory) */
export type PressedOn = Readonly<Record<string, (Pressed & { via?: 'number' | 'new' | 'text'; was?: string }) | null>>
export function okKey(id: string): string
export function heldKey(id: string, sum: string): string
export function isHeld(key: string): boolean
export function goneSum(sum: string): string
export const DOC_PR: string
export const PRESSED_GREP: readonly string[]
export function isRecord(line: string): boolean
export function pressedLine(file: string, key: string, p: Pressed | null): string
/** 읽지 못했으면(null) null을 준다. 글 뒤의 `\x02커밋`은 그 커밋이다. history가 있으면 이제 없는 경로의 기록을 이어받는다 */
export function readPressed(messages: readonly string[], history?: SpecHistory): (file: string) => PressedOn
export function readPressed(messages: readonly string[] | null, history?: SpecHistory): (file: string) => PressedOn | null
export interface HistoryRow { id: string; title: string; files: string[]; adds: string[]; drops: string[]; moves: [string, string][] }
export function historyRow(id: string, title: string, rest: string): HistoryRow
export interface SpecHistory { renamed(file: string, id?: string): boolean; next(file: string, id?: string): { end: string; via(file: string): 'number' | 'new' | 'text' | null } | null }
export function specHistory(files: Iterable<string>, commits: readonly HistoryRow[]): SpecHistory
export function askIds(text: string): string[]
export function withoutAsks(text: string, ids: readonly string[]): string
export function changedAfterApproval(approvedText: string, text: string): string[]
export function readSpecDoc(text: string, o: { file: string; prs?: readonly SpecPr[]; approvedText?: string | null; comparedText?: string | null; updated?: string | null; pressed?: PressedOn | null; /** main의 글에서 근거가 진짜인지 보는 것 (spec-evidence.mjs realFrom). 없으면 근거의 꼴만 본다 */ real?: { points(v: string, file: string): boolean } | null }): SpecDoc
/** 옛 「내가 읽을 것」의 네 칸 이름 */
export declare const BRIEF_PARTS: readonly string[]
