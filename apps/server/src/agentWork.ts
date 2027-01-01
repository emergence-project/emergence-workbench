/**
 * 작업 설명 (12/23 명세 127 PR 2): 한 대화가 직접 하는 일의 목록과 그 목록이 최신인지의 검사. 순수 함수만 둔다 (대화를 고치는 곳은 agentWorkChats.ts).
 * - 목록은 대화 기록의 work 칸에 있다 (contract/agentWork.ts). 에이전트가 MCP work_note로 고치고, 차례는 사용자만 정한다. 순위(급함 · 보통 · 나중)는 에이전트가 적고 사용자가 바꾼다.
 * - 최신 검사 다섯은 화면을 읽을 때 계산한다. 모델을 부르지 않고, 요약의 뜻이 맞는지는 보지 않는다 (사용자가 「내 말」과 견주어 본다):
 *   1. 어느 작업에도 들지 않은 내 말  2. 확인한 뒤에 명세 · 작업 노트가 바뀐 작업  3. 적힌 단계와 이 대화의 PR 상태가 다른 작업  4. 설명을 확인하지 않고 끝난 차례
 *   5. 적힌 단계와 맡은 대화의 상태가 다른 작업 (12/27: 모두 끝났는데 열려 있음 · 완료인데 다시 일함)
 * - 이 기능을 쓰기 전의 말(since 앞)은 세지 않는다.
 * - 줄 선 말(queued)은 에이전트가 아직 읽지 않았다: 화면에는 「정리 전」으로 보이지만 에이전트의 "new"에는 들지 않는다.
 *   지금 도는 차례의 말은 그 차례가 끝날 때까지 「반영 전」으로 세지 않는다 (말할 때마다 경고가 깜빡이지 않게).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { chatEnded, chatWorking } from '@rw/core'
import { DEBATE_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { WORK_CHATS_MAX, WORK_FROM_MAX, WORK_ITEMS_MAX, WORK_SAID_MAX, WORK_SKIPPED_MAX, WorkNote, byRank, type WorkBoard, type WorkItem, type WorkLinks, type WorkNoteBody, type WorkRank, type WorkRow, type WorkSaid } from '@rw/core/contract/agentWork'
import { WORK_TELL_HEAD } from './agentWorkText.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type UserItem = Extract<ChatItem, { kind: 'user' }>
/** 작업 설명을 계산하는 데 쓰는 대화의 칸 (이 컴퓨터의 대화 · 다른 컴퓨터가 올린 대화) */
export interface WorkHost {
  rid: string
  state: string
  items: readonly ChatItem[]
  work?: unknown
  pr?: { number: number; url: string }
  merged?: string
  asked?: unknown
  screen?: boolean
  debate?: unknown
}
/** 맡은 대화의 지금: 그 일을 넘겼으면 넘겨받은 대화의 것. items = 끝난 뒤에 다시 일했는지 본다 (endedMark) */
export interface WorkChat { id: string; title: string; state: string; archived?: unknown; merged?: unknown; pr?: unknown; items?: readonly ChatItem[] }
/**
 * dir = 그 대화의 작업 폴더 (명세 · 작업 노트 파일을 읽는다. 없으면 검사 2를 건너뛴다).
 * chat = 맡은 대화를 찾는다 (없는 대화면 undefined. 이 칸이 없으면 검사 5를 건너뛴다).
 * share = 다른 컴퓨터에 올릴 것: 맡은 대화의 상태를 그쪽에서는 모르므로 맡겨서 아직 끝나지 않은 줄을 빼고 대화 칸도 뗀다 (옛 버전이 모르는 칸에 절 전체를 못 읽지도 않게)
 */
export interface WorkEnv { dir?: string; chat?: (id: string) => WorkChat | undefined; share?: true }

/** 작업 설명을 두는 대화인가: 앱이 일 하나만 시켜 연 대화 · 피드백 검수 · 토론은 두지 않는다 (work_note 도구도 없다) */
export const tracksWork = (c: Pick<WorkHost, 'rid' | 'asked' | 'screen' | 'debate'>): boolean => !c.asked && !c.screen && !c.debate && c.rid !== DEBATE_RID

/** 대화 기록의 work 칸. 모양이 맞지 않으면 없는 것으로 본다 */
export function noteOf(c: Pick<WorkHost, 'work'>): WorkNote | undefined {
  if (c.work === undefined) return undefined
  const r = WorkNote.safeParse(c.work)
  return r.success ? r.data : undefined
}
export const newNote = (at: string): WorkNote => ({ since: at, items: [], skipped: [] })

/** 에이전트가 말을 가리키는 표시 (그 말의 시각에서 만든다) */
export const refOf = (at: string): string => `m-${Date.parse(at).toString(36)}`
/** 아직 어느 작업에도 들지 않은 말 모두 */
export const NEW_REF = 'new'

const COMMAND = /^\/(compact|context|usage)(\s|$)/
/**
 * 세는 말: 사용자나 다른 대화가 이 대화에 한 말. 앱이 보낸 알림 · 보고 부탁 · 이어 가기 · 입력란 명령은 아니다.
 * 표시 없이 앱이 쓴 글(이어 하기 버튼 · 다시 켠 뒤의 카드 답 · 주 대화의 첫 점검 · CI 실패 · 충돌 · 피드백 다시 처리)은 보낼 때 그 시각을 w.app에 적어 뺀다 (agentWorkChats.ts send)
 */
const counted = (it: ChatItem, w?: WorkNote): it is UserItem => it.kind === 'user' && !it.auto && !it.nudge && !it.resumed && !COMMAND.test(it.text.trim()) && !w?.app?.includes(it.at)
const saidOf = (it: UserItem): WorkSaid => ({ at: it.at, text: it.text.slice(0, WORK_SAID_MAX) })
const LIVE_STATES = ['running', 'waiting', 'queued']

/** 이 기능을 쓰기 시작한 뒤의 말 */
export const saidSince = (c: Pick<WorkHost, 'items'>, w: WorkNote): UserItem[] => c.items.filter((it): it is UserItem => counted(it, w) && it.at >= w.since)

/** 검사 1: 어느 작업에도 들지 않고 「작업 아님」도 아닌 말 */
export function looseOf(c: Pick<WorkHost, 'items'>, w: WorkNote): UserItem[] {
  const placed = new Set([...w.items.flatMap((x) => x.from.map((f) => f.at)), ...w.skipped])
  return saidSince(c, w).filter((it) => !placed.has(it.at))
}
/** 에이전트가 읽은 말 가운데 정리 전인 것: 줄 선 말은 아직 읽지 않았다 ("new"와 에이전트에게 알리는 목록이 이것이다) */
const looseRead = (c: Pick<WorkHost, 'items'>, w: WorkNote): UserItem[] => looseOf(c, w).filter((it) => !it.queued)

/**
 * 정리 전인 말 가운데 지금 도는 차례의 말의 수 (loose의 끝에서부터): 그 차례를 연 말 · 그 차례에 섞여 읽힌 말 · 줄 선 말.
 * 차례가 끝나기 전에는 에이전트가 아직 설명을 고칠 수 있으니 「반영 전」으로 세지 않는다 (검사 4와 같은 기준)
 */
export function pendingOf(c: Pick<WorkHost, 'items' | 'state'>, loose: readonly UserItem[]): number {
  if (!LIVE_STATES.includes(c.state)) return 0
  let i = c.items.length - 1
  for (; i >= 0; i--) { const it = c.items[i]!; if (it.kind === 'user' && !it.mid && !it.queued) break }
  // 한 차례에 함께 읽힌 말(줄 섰다가 함께 넘어간 말)은 잇달아 있다
  while (i > 0 && c.items[i - 1]!.kind === 'user') i--
  const start = i < 0 ? undefined : c.items[i]!.at
  return loose.filter((it) => it.queued || (start !== undefined && it.at >= start)).length
}

/**
 * 검사 4: 새 말에 답하거나 파일을 고치고도 설명을 확인하지 않고 끝난 차례.
 * 차례는 섞여 읽히지 않은 말(mid가 아닌 말)에서 시작한다. 차례가 시작한 뒤에 work_note를 부른 적이 없으면(checked가 그 앞) 걸린다. 도는 차례는 아직 끝나지 않았다.
 * 돌려주는 것: 걸린 차례마다 그 차례에 든 세는 말의 시각
 */
export function openTurns(c: Pick<WorkHost, 'items' | 'state'>, w: WorkNote): string[][] {
  const out: string[][] = []
  let cur: { start: string; said: string[]; acted: boolean } | undefined
  const close = () => { if (cur?.acted && cur.start > (w.checked ?? '')) out.push(cur.said) }
  for (const it of c.items) {
    if (it.at < w.since) continue
    if (it.kind === 'user' && !it.mid) { close(); cur = { start: it.at, said: [], acted: false } }
    if (!cur) continue
    if (counted(it, w)) cur.said.push(it.at)
    else if (it.kind === 'edit' || (it.kind === 'text' && !it.sub && cur.said.length > 0)) cur.acted = true
  }
  if (!LIVE_STATES.includes(c.state)) close()
  return out
}

/** 이보다 큰 파일은 읽지 않고 크기와 고친 때를 지문으로 쓴다 (화면을 읽을 때마다 큰 파일을 통째로 읽어 서버가 멈추지 않게) */
export const SOURCE_READ_MAX = 1_000_000
/** 작업 폴더 안 파일의 지문. 폴더 밖 · 없는 파일 · 파일이 아닌 것 · 못 읽는 파일은 없음 */
export function sourceHash(dir: string | undefined, rel: string): string | undefined {
  if (!dir || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) return undefined
  try {
    const file = path.join(dir, rel), st = fs.statSync(file)
    if (!st.isFile()) return undefined
    if (st.size > SOURCE_READ_MAX) return `${st.size}:${st.mtimeMs}`
    return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 16)
  } catch { return undefined }
}
/** 프로젝트 저장소 안 작업 노트의 자리 (tasks.ts: workbench/tasks/<id>.md) */
const taskFile = (id: string) => path.posix.join('workbench', 'tasks', `${id}.md`)
/** 그 작업의 원본(명세 · 작업 노트)의 지금 지문 */
export function seenOf(x: Pick<WorkItem, 'links'>, env: WorkEnv): NonNullable<WorkItem['seen']> | undefined {
  const spec = x.links?.spec ? sourceHash(env.dir, x.links.spec) : undefined
  const task = x.links?.task ? sourceHash(env.dir, taskFile(x.links.task)) : undefined
  return spec || task ? { ...(spec && { spec }), ...(task && { task }) } : undefined
}

/** 이 작업을 맡은 대화가 있는가 */
export const handedOut = (x: Pick<WorkItem, 'chats'>): boolean => !!x.chats?.length

/** 그 작업에 이은 대화 가운데 지금 있는 것 */
const liveChats = (x: WorkItem, env: WorkEnv): WorkChat[] => (x.chats ?? []).flatMap((k) => env.chat?.(k.id) ?? [])
/**
 * 열린 작업의 맡은 대화가 모두 끝난 지금의 표시 (끝나지 않았으면 없음): 끝난 까닭 · 대화마다 마지막으로 말을 받은 때.
 * 대화는 말을 받아야 다시 일하므로, 다시 일했다 끝나면 표시가 달라진다. 합친 뒤에 보관만 한 것은 같은 표시다
 */
function endedMark(x: WorkItem, env: WorkEnv): string | undefined {
  if (!env.chat || !x.chats?.length || !open(x)) return undefined
  const live = liveChats(x, env)
  if (!live.length) return 'gone'
  if (!live.every(chatEnded)) return undefined
  return [live.some((k) => k.pr && !k.merged) ? 'closed' : 'ended', ...live.map((k) => `${k.id}@${[...(k.items ?? [])].reverse().find((it) => it.kind === 'user')?.at ?? ''}`)].join(' ')
}

/** 검사 5: 적힌 단계와 맡은 대화의 상태가 다른가. 끝난 것을 보고도 에이전트가 단계나 지금을 적어 열어 둔 작업(told)은 그 대화의 상태가 또 바뀔 때까지 걸리지 않는다 */
function chatStale(x: WorkItem, env: WorkEnv): string | undefined {
  if (x.stage === 'done') return liveChats(x, env).some(chatWorking) ? t('완료한 작업인데 맡은 대화가 다시 일합니다', 'The item is done, but its conversation is working again') : undefined
  const mark = endedMark(x, env)
  if (!mark || mark === x.told) return undefined
  if (mark === 'gone') return t('맡은 대화를 지웠습니다. 다시 맡겨야 합니다', 'Its conversation was deleted; hand it over again')
  return mark.startsWith('closed') ? t('PR을 합치지 않고 맡은 대화를 닫았습니다', 'Its conversation was closed without merging the pull request') : t('맡은 대화가 모두 끝났는데 작업이 열려 있습니다', 'All its conversations ended, but the item is still open')
}

type Stale = NonNullable<WorkRow['stale']>
/** 검사 2 · 3 · 5: 그 작업에 걸린 것. 맡긴 작업의 명세 · 작업 노트는 맡은 대화가 고치므로 검사 2를 하지 않는다 */
export function itemStale(x: WorkItem, c: Pick<WorkHost, 'pr' | 'merged'>, env: WorkEnv): Stale {
  const out: Stale = []
  if (!shown(x)) return out
  if (handedOut(x)) { const why = chatStale(x, env); return why ? [{ kind: 'chat', why }] : out }
  if (env.dir) {
    const now = seenOf(x, env)
    if (x.links?.spec && now?.spec !== x.seen?.spec) out.push({ kind: 'source', why: t('확인한 뒤에 명세가 바뀌었습니다', 'The spec changed after it was confirmed') })
    if (x.links?.task && now?.task !== x.seen?.task) out.push({ kind: 'source', why: t('확인한 뒤에 작업 노트가 바뀌었습니다', 'The task note changed after it was confirmed') })
  }
  // 앱이 상태를 아는 PR은 이 대화의 PR뿐이다
  if (x.links?.pr !== undefined && c.pr && x.links.pr === c.pr.number) {
    if (c.merged && x.stage !== 'done') out.push({ kind: 'stage', why: t(`PR #${c.pr.number}은 합쳐졌는데 단계가 완료가 아닙니다`, `PR #${c.pr.number} is merged, but the stage is not done`) })
    else if (!c.merged && x.stage === 'done') out.push({ kind: 'stage', why: t(`단계는 완료인데 PR #${c.pr.number}은 아직 합쳐지지 않았습니다`, `The stage is done, but PR #${c.pr.number} is not merged yet`) })
    else if (!c.merged && x.stage === 'todo') out.push({ kind: 'stage', why: t(`단계는 시작 전인데 PR #${c.pr.number}이 열려 있습니다`, `The stage is not started, but PR #${c.pr.number} is open`) })
  }
  return out
}

/** 사용자가 차례를 정했는가 (에이전트에게 한 번 알린다) */
export const userPlaced = (w: WorkNote): boolean => !!w.order?.length

/** 차례: 순위(급함 → 보통 → 나중)대로. 같은 순위 안에서는 사용자가 정한 차례가 먼저이고, 거기에 없는 작업은 적힌 차례대로 뒤에 온다 */
export function orderedItems(w: WorkNote): WorkItem[] {
  const by = new Map(w.items.map((x) => [x.id, x]))
  const first = (w.order ?? []).flatMap((id) => { const x = by.get(id); by.delete(id); return x ? [x] : [] })
  const all = [...first, ...w.items.filter((x) => by.has(x.id))]
  // 끝난 작업에는 순위가 뜻이 없다
  return [...byRank(all.filter(open)), ...all.filter((x) => !open(x))]
}

/** 원본이 따로 있는 작업인가 (명세 · 작업 노트 · 피드백 · 할 일 · PR): 화면은 요약과 링크만 두고, 바꿀 것 · 완료 조건 · 건드릴 영역은 그 원본에 있다 */
export const sourced = (x: Pick<WorkItem, 'links'>): boolean => !!x.links && Object.values(x.links).some((v) => v !== undefined)

const links = new WeakMap<object, string | undefined>()
/** 이 대화가 지금 맡은 명세 (목록의 줄 · 제목 옆 · PR의 명세 줄): 끝나지 않은 작업이 가리키는 명세가 하나일 때만. 다른 대화에 맡긴 작업의 명세는 그 대화의 것이다. 목록을 그릴 때마다 부르므로 읽은 것을 기억한다 (work 칸은 고칠 때마다 새 객체다) */
export function specHeld(c: Pick<WorkHost, 'work'>): string | undefined {
  if (!c.work || typeof c.work !== 'object') return undefined
  if (links.has(c.work)) return links.get(c.work)
  const specs = new Set(noteOf(c)?.items.filter((x) => open(x) && !handedOut(x)).flatMap((x) => x.links?.spec ?? []))
  const one = specs.size === 1 ? [...specs][0] : undefined
  links.set(c.work, one)
  return one
}

/** 앱이 대화를 열며 넣는 첫 작업 (명세 133 PR 4): 출처의 링크를 채우고 첫 말을 그 작업에 잇는다. 고친 새 목록을 돌려준다 */
export function seededNote(c: Pick<WorkHost, 'items' | 'work'>, title: string, from: WorkLinks, env: WorkEnv, at: string): WorkNote | undefined {
  const w = noteOf(c)
  if (!w) return undefined
  w.next = (w.next ?? w.items.length) + 1
  const seen = seenOf({ links: from }, env)
  w.items.push({ id: `w${w.next}`, title: clip(title, 80), stage: 'doing', from: saidSince(c, w).map(saidOf), links: from, checked: at, ...(seen && { seen }) })
  return w
}

/** 다른 PR 번호의 주소: 이 대화의 PR 주소에서 번호만 바꾼다 */
const prUrl = (c: Pick<WorkHost, 'pr'>, n: number): string | undefined => (c.pr ? (c.pr.number === n ? c.pr.url : c.pr.url.replace(/\/\d+\/?$/, `/${n}`)) : undefined)

type Shown = WorkItem & { stage: WorkRow['stage'] }
/** 이 목록에 보이는 작업: 맡은 대화를 적지 않은 옛 맡긴 작업(handed)은 빠지고, 그 대화는 앱이 만든 줄로 보인다 (화면 workLines.ts) */
const shown = (x: WorkItem): x is Shown => x.stage !== 'handed'
/** 아직 하는 작업 */
const open = (x: WorkItem): boolean => x.stage === 'todo' || x.stage === 'doing'

/** 순위를 적는다. 보통은 칸을 비운다 */
function setRank(x: WorkItem, rank: WorkRank): void { if (rank === 'normal') delete x.rank; else x.rank = rank }

/** 작업에 맡은 대화를 잇는다 (앱이 대화를 열 때). 맡기면 시작한 것이다. 그 작업이 없으면 false */
export function linkChat(w: WorkNote, item: string, chat: { id: string; title: string }): boolean {
  const x = w.items.find((y) => y.id === item)
  if (!x) return false
  x.chats = [...(x.chats ?? []).filter((k) => k.id !== chat.id), { id: chat.id, title: chat.title }].slice(-WORK_CHATS_MAX)
  x.stage = 'doing'
  return true
}

/** 에이전트가 「사용자의 답을 기다린다」고 적고 차례를 끝낸 대화인가 (work_note asks). 그 뒤에 새 말이 오면 풀린다. 목록을 그릴 때마다 부르므로 칸 하나만 읽는다 */
export const toldAsks = (c: Pick<WorkHost, 'items' | 'work'>): boolean => toldAsksAt(c) !== undefined
/** 그렇게 적은 때 (agentDoneWait.ts) */
export function toldAsksAt(c: Pick<WorkHost, 'items' | 'work'>): string | undefined {
  const at = c.work && typeof c.work === 'object' && 'asks' in c.work ? c.work.asks : undefined
  if (typeof at !== 'string') return undefined
  for (let i = c.items.length - 1; i >= 0; i--) { const it = c.items[i]!; if (it.kind === 'user' && !it.auto) return it.at <= at ? at : undefined }
  return at
}

function rowOf(x: Shown, c: WorkHost, env: WorkEnv): WorkRow {
  const stale = itemStale(x, c, env), has = sourced(x), l = x.links, url = l?.pr === undefined ? undefined : prUrl(c, l.pr)
  const seen = new Set<string>()
  // 두 대화가 한 대화로 이어졌으면(넘겨받음) 한 번만
  const chats = env.share ? [] : (x.chats ?? []).flatMap((k): NonNullable<WorkRow['chats']> => {
    const now = env.chat?.(k.id), id = now?.id ?? k.id
    if (seen.has(id)) return []
    seen.add(id)
    return [{ id, title: now?.title ?? k.title, ...(env.chat && !now && { gone: true as const }) }]
  })
  return {
    id: x.id, title: x.title, stage: x.stage, ...(x.brief && { brief: x.brief }), ...(x.now && { now: x.now }),
    ...(!has && x.change && { change: x.change }), ...(!has && x.done && { done: x.done }), ...(!has && x.areas && { areas: x.areas }), ...(x.place && { place: x.place }),
    said: x.from.map((f) => ({ ...f })),
    ...(l?.spec && { spec: l.spec }), ...(l?.task && !c.rid.startsWith('_') && { task: { rid: c.rid, id: l.task } }), ...(l?.feedback && { feedback: l.feedback }), ...(l?.todo && { todo: l.todo }),
    ...(l?.pr !== undefined && { pr: { number: l.pr, ...(url && { url }) } }),
    ...(has && { sourced: true as const }), ...(chats.length && { chats }), ...(stale.length && { stale }),
    // 다른 컴퓨터에는 순위 칸을 올리지 않는다: 줄은 이미 순위대로이고, 옛 버전은 모르는 칸이 있으면 절 전체를 읽지 못한다
    ...(x.rank && !env.share && { rank: x.rank }),
  }
}

/** 작업 현황의 「작업 설명」 절. 작업 설명을 두지 않는 대화와 아직 쓰기 전인 대화는 없음. 다른 컴퓨터에는 이것을 그대로 올린다 (agentShare.ts: 받는 쪽이 readonly를 붙인다) */
export function boardWork(c: WorkHost, env: WorkEnv = {}): WorkBoard | undefined {
  const w = tracksWork(c) ? noteOf(c) : undefined
  if (!w) return undefined
  const rows = orderedItems(w).filter(shown).filter((x) => !env.share || !handedOut(x) || !open(x)).map((x) => rowOf(x, c, env))
  const loose = looseOf(c, w), at = new Set(loose.map((it) => it.at)), pending = pendingOf(c, loose)
  // 정리 전인 말로 이미 센 차례는 다시 세지 않는다
  const turns = openTurns(c, w).filter((said) => !said.some((s) => at.has(s))).length
  const stale = loose.length - pending + rows.reduce((n, r) => n + (r.stale?.length ?? 0), 0) + turns
  return { rows, loose: loose.map(saidOf), turns, stale, ...(pending && { pending }), ...(w.checked && { checked: w.checked }), ...(w.order?.length && { ordered: true as const }) }
}

const clip = (s: string, n: number) => { const one = s.replace(/\s+/g, ' ').trim(); return one.length > n ? `${one.slice(0, n - 1)}…` : one }

/** 걸린 것을 에이전트가 읽는 짧은 줄로 (다음에 보내는 말 뒤 · work_note의 답) */
function staleLines(c: WorkHost, w: WorkNote, env: WorkEnv): string[] {
  const loose = looseRead(c, w), at = new Set(looseOf(c, w).map((it) => it.at))
  const turns = openTurns(c, w).filter((said) => !said.some((s) => at.has(s))).length
  const items = orderedItems(w).flatMap((x) => itemStale(x, c, env).map((s) => `${x.id} "${clip(x.title, 40)}": ${s.kind === 'source' ? 'its spec or task note changed after you confirmed it; read it again' : s.kind === 'chat' && x.stage !== 'done' ? `${s.why}. Set it done, or write in now what it waits for` : s.why}`))
  return [
    ...(loose.length ? [`In no work item yet: ${loose.slice(-8).map((it) => `${refOf(it.at)} "${clip(it.text, 60)}"`).join('; ')}${loose.length > 8 ? ` (and ${loose.length - 8} earlier)` : ''}`] : []),
    ...items,
    ...(turns ? [`${turns} turn${turns > 1 ? 's' : ''} ended without confirming the work list`] : []),
  ]
}

/**
 * 앱이 다음에 보내는 말 뒤에 붙이는 짧은 목록 (걸린 것이 없고 알릴 차례도 없으면 없음). 이것 때문에 대화를 깨우지 않는다.
 * 사용자가 차례를 바꿨으면 그 차례도 한 번 알린다 (orderTold).
 * 에이전트가 work_note를 한 번이라도 부른 대화에만 붙인다 (checked): 도구가 없는 실행기 · 도구를 뺀 대화에 쓸 수 없는 도구를 말마다 되풀이해 알리지 않게.
 * 한 번도 부르지 않은 대화는 화면의 「반영 전」으로만 드러난다 (화면이 그렇게 말한다, workNoteRows.ts staleFoot).
 * 이 기능 전에 세션을 연 대화는 여는 안내를 받지 못했으니 그 안내를 한 번 붙인다 (agentWorkChats.ts tellWork)
 */
export function workTell(c: WorkHost, w: WorkNote, env: WorkEnv = {}): string | undefined {
  if (!w.checked) return undefined
  const lines = staleLines(c, w, env)
  if (userPlaced(w) && !w.orderTold) lines.push(`The user set the order of the work items: ${orderedItems(w).filter(open).map((x) => `${x.id} "${clip(x.title, 40)}"${rankWord(x)}`).join(' → ')}. Work in that order; you cannot change it`)
  if (!lines.length) return undefined
  return `${WORK_TELL_HEAD}\n${lines.map((l) => `- ${l}`).join('\n')}\nCall work_note once in this turn to bring it up to date.`
}

/** 에이전트가 읽는 순위: 보통은 적지 않는다 */
const rankWord = (x: WorkItem): string => (x.rank ? ` (${x.rank})` : '')

/**
 * 다른 컴퓨터의 대화를 이어 갈 때 가져오는 작업 목록 (명세 186 PR 3): 작업과 사용자가 정한 차례 · 순위는 그대로 둔다.
 * 맡은 대화는 그 컴퓨터에 있어 여기서는 「지워짐」으로 잘못 보이므로 잇지 않고, 첫 지시에 글로 알린다 (workCarry). 옮겨 온 앞 줄은 새 말로 세지 않는다 (since)
 */
export function carriedNote(raw: unknown, at: string): WorkNote | undefined {
  const w = noteOf({ work: raw })
  if (!w) return undefined
  return {
    since: at, skipped: [], items: w.items.map(({ chats: _c, told: _t, ...x }) => x),
    ...(w.order && { order: w.order }), ...(w.next !== undefined && { next: w.next }), ...(w.checked && { checked: at }),
  }
}
/** 이어 가는 에이전트에게 알리는 가져온 목록: 끝나지 않은 작업과, 그 컴퓨터에서 맡았던 대화. 없으면 빈 목록 */
export function workCarry(raw: unknown, machine: string): string[] {
  const w = noteOf({ work: raw }), rows = w ? orderedItems(w).filter(open) : []
  if (!rows.length) return []
  return [[
    `[Your work list came along. Open items, in order:`,
    ...rows.map((x) => `- ${x.id} [${x.stage}] ${clip(x.title, 80)}${rankWord(x)}${x.now ? ` · ${clip(x.now, 120)}` : ''}${x.chats?.length ? ` · was handed to ${x.chats.map((k) => `"${clip(k.title, 40)}" (${k.id})`).join(', ')} on ${machine}, which does not run here` : ''}`),
    `Check what is still true before you go on.]`,
  ].join('\n')]
}

const bad = (ko: string, en: string) => new WorkbenchError(400, t(ko, en))

/**
 * work_note: 작업을 더하고 고치고, 말을 작업에 잇고, 「작업 아님」을 적고, 「바뀐 것 없음」을 확인한다. w를 고치고 에이전트가 읽을 답을 돌려준다.
 * 사용자가 정한 차례(order)는 건드리지 않는다: 새 작업은 같은 순위의 뒤에 온다.
 */
export function applyWorkNote(c: WorkHost, w: WorkNote, b: WorkNoteBody, env: WorkEnv, at: string): string {
  if (!b.items?.length && !b.skip?.length && !b.unchanged && b.asks === undefined) throw bad('바꿀 것이 없습니다. 작업(items) · 작업 아님(skip) · 바뀐 것 없음(unchanged) 가운데 하나를 주세요', 'Nothing to do: pass items, skip or unchanged')
  const said = new Map(saidSince(c, w).map((it) => [refOf(it.at), it]))
  const resolve = (refs: string[]): UserItem[] => refs.flatMap((r) => {
    if (r === NEW_REF) return looseRead(c, w) // 줄 선 말은 에이전트가 아직 읽지 않았다: 가져가지 않는다
    const it = said.get(r)
    if (!it) throw bad(`그런 말이 없습니다: ${r}`, `No such message: ${r}. Use "${NEW_REF}" for every message not yet in a work item, or one of: ${[...said.keys()].slice(-10).join(', ') || '(none)'}`)
    return [it]
  })
  // 말을 먼저 다 찾는다: 한 작업이 new를 가져가도 같은 부름의 다른 작업 · skip이 같은 말을 가리킬 수 있게
  const froms = (b.items ?? []).map((x) => (x.from ? resolve(x.from) : []))
  const skips = b.skip ? resolve(b.skip) : []
  // 맡은 대화의 id도 고치기 전에 본다. 이미 이어 둔 대화는 그사이 지워졌어도 그대로 둘 수 있다
  const kept = new Map(w.items.flatMap((x) => (x.chats ?? []).map((k) => [k.id, k.title] as const)))
  const chats = (b.items ?? []).map((x) => x.chats && [...new Set(x.chats)].map((id) => {
    const title = env.chat?.(id)?.title ?? kept.get(id)
    if (title === undefined) throw bad(`그런 대화가 없습니다: ${id}`, `No such conversation: ${id}`)
    return { id, title }
  }))
  const notes: string[] = [], cut: string[] = []
  ;(b.items ?? []).forEach((x, i) => {
    let item = x.id ? w.items.find((y) => y.id === x.id) : undefined
    if (x.id && !item) throw bad(`그런 작업이 없습니다: ${x.id}`, `No such work item: ${x.id}`)
    if (!item) {
      if (!x.title || !x.stage) throw bad('새 작업에는 제목(title)과 단계(stage)가 있어야 합니다', 'A new work item needs title and stage')
      w.next = (w.next ?? w.items.length) + 1
      item = { id: `w${w.next}`, title: x.title, stage: x.stage, from: [], checked: at }
      w.items.push(item)
    }
    if (x.title) item.title = x.title
    if (x.stage) item.stage = x.stage
    for (const k of ['brief', 'now', 'change', 'done', 'areas', 'place'] as const) if (x[k] !== undefined) { if (x[k]) item[k] = x[k]; else delete item[k] }
    if (x.rank) setRank(item, x.rank)
    if (x.links) { if (sourced(x)) item.links = x.links; else delete item.links }
    if (chats[i]) { if (chats[i]!.length) item.chats = chats[i]; else delete item.chats }
    // 맡은 대화를 이은 작업은 목록에 남는다: 상태는 그 대화에서 나온다
    if (item.stage === 'handed' && handedOut(item)) item.stage = 'doing'
    for (const it of froms[i]!) if (!item.from.some((f) => f.at === it.at)) item.from.push(saidOf(it))
    // 한 작업에 말이 끝없이 쌓이지 않게 오래된 말부터 뺀다. 뺀 말은 정리된 것으로 남긴다 (다시 「정리 전」이 되지 않게)
    cut.push(...item.from.splice(0, Math.max(0, item.from.length - WORK_FROM_MAX)).map((f) => f.at))
    // 원본은 하나다: 명세 · 작업 노트 · 피드백 · PR이 있으면 자세한 것은 거기에 두고 여기는 요약과 링크만
    if (sourced(item) && (item.change || item.done || item.areas)) { delete item.change; delete item.done; delete item.areas; notes.push(`${item.id}: it links to a source, so change, done and areas are not kept here; the source holds them`) }
    item.checked = at
    // 맡은 대화가 끝난 뒤에 단계나 지금을 적으면 알고 열어 둔 것이다: 같은 까닭으로 다시 알리지 않는다. 끝난 줄 모르고 적었을 수 있어 처음 한 번은 답에 알린다
    const mark = endedMark(item, env)
    if (!mark) delete item.told
    else if ((x.now || x.stage) && item.told !== mark) {
      item.told = mark
      notes.push(`${item.id}: its conversations ended or were deleted, and you kept it open. The app will not list it again until their state changes; set it done if nothing is left`)
    }
    const seen = seenOf(item, env)
    if (seen) item.seen = seen; else delete item.seen
  })
  const placed = new Set(w.items.flatMap((x) => x.from.map((f) => f.at)))
  // 작업에 든 말은 「작업 아님」이 아니다
  w.skipped = [...new Set([...w.skipped, ...cut, ...skips.map((it) => it.at)])].filter((s) => !placed.has(s)).slice(-WORK_SKIPPED_MAX)
  if (b.unchanged) for (const x of w.items) { x.checked = at; const seen = seenOf(x, env); if (seen) x.seen = seen; else delete x.seen }
  // 끝났거나 맡긴 작업이 쌓이면 오래된 것부터 뺀다. 그 작업이 나온 말은 정리된 것으로 남긴다 (다시 「정리 전」이 되지 않게)
  for (let over = w.items.length - WORK_ITEMS_MAX; over > 0; over--) {
    const old = w.items.findIndex((x) => !open(x))
    if (old < 0) throw new WorkbenchError(409, t(`작업이 ${WORK_ITEMS_MAX}개를 넘습니다. 끝난 작업의 단계를 완료(done)로 바꾸거나 작업을 합치세요`, `More than ${WORK_ITEMS_MAX} work items. Mark finished ones done or merge items`))
    const [gone] = w.items.splice(old, 1)
    w.skipped = [...new Set([...w.skipped, ...gone!.from.map((f) => f.at)])].slice(-WORK_SKIPPED_MAX)
    if (w.order) w.order = w.order.filter((id) => id !== gone!.id)
  }
  if (b.asks !== undefined) { if (b.asks) w.asks = at; else delete w.asks }
  // 기다린다고만 적은 부름은 목록을 확인한 것이 아니다
  if (b.items?.length || b.skip?.length || b.unchanged) w.checked = at
  if (userPlaced(w)) w.orderTold = true
  return workReply(c, w, env, notes)
}

/** work_note의 답: 지금 목록(차례대로)과 아직 걸린 것 */
export function workReply(c: WorkHost, w: WorkNote, env: WorkEnv, notes: string[] = []): string {
  const left0 = orderedItems(w).filter(open), done = w.items.length - left0.length
  const left = staleLines(c, w, env)
  return [
    left0.length ? `Work items${w.order?.length ? ' (by rank, then in the order the user set; you cannot change that order)' : ''}:` : 'No open work items.',
    ...left0.map((x) => `- ${x.id} [${x.stage}] ${clip(x.title, 60)}${rankWord(x)}${x.chats?.length ? ` (conversations: ${x.chats.map((k) => env.chat?.(k.id)?.id ?? k.id).join(', ')})` : ''}`),
    ...(done ? [`(${done} done or handed over)`] : []),
    ...notes.map((n) => `Note: ${n}`),
    ...(left.length ? ['Still behind:', ...left.map((l) => `- ${l}`)] : ['The work list is up to date.']),
  ].join('\n')
}
