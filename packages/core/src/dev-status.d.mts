/** dev-status.mjs의 타입. 설명은 그 파일에 있다 */
import type { AskOption, SpecDoc, SpecQuestion } from './spec-doc.mjs'
import type { SpecBranch } from './spec-progress.mjs'
import type { SpecRevisit } from './spec-revisit.mjs'

export interface Words { ko: string; en: string }
/** 줄을 누르면 가는 곳 */
export type StatusTo =
  | { kind: 'doc'; path: string; /** 초안이면 AppDocSource.id */ from?: string }
  | { kind: 'pr'; url: string }
  | { kind: 'todo'; id: string }
  | { kind: 'ask'; id: string }
  | { kind: 'feedback' }
  | { kind: 'chat'; id: string }
/** 물음의 답을 적을 글. 대화가 남긴 물음과 피드백은 줄(StatusRow)로만 보인다: 물음의 화면에는 답을 적을 글이 있는 것만 온다 */
export type AskTo = Extract<StatusTo, { kind: 'doc' | 'todo' }>
export interface StatusRow { title: string; area: string[]; sub: Words; /** 「겹치는 파일」과, 올리지 않았고 명세도 모르는 일은 갈 곳이 없어 null이다 */ to: StatusTo | null }
export interface StatusGroup {
  id: string
  name: Words
  note: Words | null
  /** 전체 수. 확인할 것은 줄(명세)이 아니라 항목을 센다 */
  count: number
  /** 줄이 세는 것과 다른 단위일 때 그 이름 */
  unit: Words | null
  rows: StatusRow[]
  /** 열린 PR이나 작업 폴더를 읽지 못해 줄을 낼 수 없다. 까닭은 note에 있다 */
  unknown?: boolean | undefined
}
export interface StatusSection { id: string; name: Words; note: Words | null; count: number; groups: StatusGroup[] }
export interface StatusTodo { id: string; number: number | null; title: string; /** 마크다운 */ body: string; /** 비어 있으면 시작할 수 있다 */ waits: Words[] }
export interface StatusAsk { id: string; title: string; background: string | null; options: AskOption[]; multi?: boolean | undefined; recommended?: string[] | undefined; talk?: true | undefined; source: Words; to: AskTo; /** 맡은 브랜치에만 있는 물음이면 그 자리: 답할 때 넣는다 */ from?: string }
export interface DevStatus {
  at: string
  mainAt: string | null
  version: string | null
  prs: { at: string | null; error: string | null }
  /** 대화까지 모았는가 (앱이 만든 것) */
  chats: boolean
  sections: StatusSection[]
  later: number
  todos: { mine: StatusTodo[]; next: StatusTodo[]; later: StatusTodo[] }
  questions: StatusAsk[]
  /** 할 일 파일의 세 갈래 밖에 적혀 읽지 못한 줄 */
  unread: string[]
}

export interface TodoItem { id: string; number: number | null; title: string; body: string; waits: string[]; questions: SpecQuestion[] }
export interface TodoFile { mine: TodoItem[]; next: TodoItem[]; later: TodoItem[]; /** 세 갈래 밖에 적힌 줄 */ unread: string[] }
export type PrCi = 'ok' | 'fail' | 'run' | 'cancel' | 'none'
export interface StatusPr {
  number: number
  title: string
  branch: string
  files: string[]
  updatedAt: string
  url: string
  trusted: boolean
  /** 마지막 커밋 */
  oid?: string
  draft?: boolean
  /** null = 받지 못함 */
  ci?: PrCi | null
  auto?: boolean
  /** 바뀐 파일을 받지 못했다: files가 비어도 「고치는 파일 없음」이 아니다 */
  filesMissing?: boolean
}
export interface StatusChat { id: string; title: string; branch?: string; state: string; /** 지금 일하거나 줄 서 있다 */ live: boolean; /** 사용자에게 묻고 멈춘 글 */ question?: string }
/** 하는 일 하나 (명세 135, apps/server/src/devWork.mjs가 찾는다). 경로는 없고 폴더 이름만 있다 */
export interface GatheredWorkItem {
  /** `pr:<번호>` · `branch:<이름>` · `folder:<차례>` */
  key: string
  /** 브랜치 없는 폴더면 null */
  branch: string | null
  /** 이 브랜치의 열린 PR. 없으면 PR 없는 일이다 */
  pr: number | null
  pushed: boolean
  folders: { name: string; /** 앱 고치기 대화의 작업 폴더 */ chat: boolean }[]
  /** main에 아직 없는 고침. 커밋하지 않은 파일도 든다 */
  files: string[]
  /** 커밋 글의 `명세:` 줄, 새것부터 */
  lines: string[]
  updated: string | null
  started: string | null
  /** main과 부딪히는 파일. 합쳐 보지 못했으면 null */
  main: string[] | null
}
export interface GatheredWork {
  list: GatheredWorkItem[]
  /** 서로 부딪히는 일과 그 파일 */
  pairs: { a: string; b: string; files: string[] }[]
  /** 합쳐 보지 못한 짝 */
  failed: [string, string][]
  /** 서로 합쳐 본 일들 */
  checked: string[]
  /** 읽지 못한 작업 폴더 수 */
  missed: number
  /** 때가 지나 덜 본 결과: 이미 합친 일이 섞여 있어 줄로 보이지 않는다 */
  cut?: boolean
  /** 지금 것을 몰라 앞서 끝까지 모은 것을 쓸 때, 그것을 모은 때 */
  asOf?: string
}
export interface FileWorks {
  rows: { name: Words; files: string[] }[]
  /** 이 파일을 고치지만 사흘 넘게 멈춘 일의 수 */
  idle: number
  /** 이 파일을 고치는 다른 계정의 PR 수: 제목은 싣지 않는다 */
  others: number
  /** 보지 못한 것이나 덜 새로운 것 */
  gaps: Words[]
}
export interface SpecOverlaps { mine: Words[]; rows: { name: Words; files: string[] }[] }
export interface DevStatusInput {
  /** main의 명세 · 목표와 믿는 초안. from · where · prs는 초안이 있는 곳 */
  specs: { spec: SpecDoc; from?: string; where?: Words; prs?: number[]; /** 맡은 브랜치에만 있는 것 */ branches?: readonly SpecBranch[]; /** 나중에 다시 볼 명세 (spec-revisit.mjs) */ revisit?: SpecRevisit | null | undefined }[]
  prs: StatusPr[]
  /** 새것부터 */
  merged: { number: number; title: string; date: string }[]
  todo: TodoFile
  /** 에이전트 차례인 피드백 수. 모르면 null */
  feedback?: number | null
  /** 앱 고치기 대화. 앱이 꺼져 있으면 null */
  chats?: StatusChat[] | null
  version?: string | null
  repo?: string | null
  at: string
  mainAt?: string | null
  prsAt?: string | null
  prsError?: string | null
  /** PR 없는 일과 부딪히는 파일. 읽지 못했으면 null, 모으지 않았으면 없음: 그때는 고치는 파일이 같으면 겹친다고 본다 */
  work?: GatheredWork | null
  /** 지금 것을 모르는 까닭: work가 null이거나 앞서 모은 것(asOf)일 때. 없으면 읽기 실패 */
  workWhy?: WorkWhy | undefined
}
/** collecting = 앱이 아직 모으는 중, stopped = 앱이 모으다 한도를 넘겨 멈춤, cut = 앱 없이 모으다 때가 지남 */
export type WorkWhy = 'collecting' | 'stopped' | 'cut'

export const TODO_FILE: string
export const STATUS_ROWS: number
export const STALLED_DAYS: number
export function readTodo(text: string): TodoFile
export function openTodos(todo: TodoFile, specs: readonly SpecDoc[]): TodoFile
export function todoAsks(todos: TodoFile): { id: string; title: string; todo: string; item: TodoItem; q: SpecQuestion }[]
export function specAsks(s: SpecDoc): { id: string; q: SpecQuestion }[]
export function ciOf(checks: readonly Record<string, unknown>[] | null | undefined): PrCi | null
export function repoWeb(remote: string | null | undefined): string | null
export function buildDevStatus(input: DevStatusInput): DevStatus
export function specOverlaps(spec: SpecDoc, o: Pick<DevStatusInput, 'prs' | 'work' | 'chats' | 'at'> & { specs?: DevStatusInput['specs'] }): SpecOverlaps
export function specOverlapText(spec: SpecDoc, o: SpecOverlaps): string
/** 하는 일을 몰라 견주지 못했다는 글과 그 까닭 */
export function workUncompared(why?: WorkWhy): Words
/** not = 묻는 대화의 브랜치: 자기 일은 뺀다 */
export function fileWorks(files: readonly string[], o: Pick<DevStatusInput, 'prs' | 'work' | 'workWhy' |'chats' | 'at' | 'prsAt' | 'prsError'> & { not?: string | undefined }): FileWorks
/** max = 줄 수. 넘으면 나머지는 수만 */
export function fileWorksText(files: readonly string[], r: FileWorks, max?: number): string
export function statusLine(row: StatusRow, short?: boolean): string
export function unreadNote(s: DevStatus): Words | null
export function statusNames(s: DevStatus): string[]
export function devStatusText(s: DevStatus, only?: string | null): string | null
