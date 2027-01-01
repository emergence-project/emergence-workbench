// 「수정 검토」의 댓글을 어느 대화가 받을지 (12/28 사용자 결정): 처음 값과 고르는 목록. 보내고 답을 붙이는 일은 서버 noteComments.ts
import { canEditNote, canTakeComment, LIBRARY_RID } from '@rw/core'
import { projectName } from './AgentChatParts'
import { APP_RID, type ChatRow, type EditTarget, type NoteChats } from './api'
import { tokensName } from './agentTokens'
import { lang, plural, t } from './i18n'

/** 고른 받을 대화: 대화 id, 또는 새 대화 */
export type Receiver = { chat: string } | 'new'

export const ridOf = (tg: EditTarget): string => (tg.kind === 'concept' ? LIBRARY_RID : tg.rid)
/** 받는 대화가 지금 일하는 중인가: 댓글은 그 차례가 끝난 뒤에 읽힌다 */
export const working = (c: Pick<ChatRow, 'state'>): boolean => c.state === 'running' || c.state === 'waiting' || c.state === 'queued'

/** 고를 수 있는 대화. localOnly = 대화를 서버 컴퓨터에 두는 설정: 수정 검토는 이 컴퓨터의 것이라 여기서 도는 대화만 받는다 */
export const takers = (rows: readonly ChatRow[], localOnly: boolean): ChatRow[] => rows.filter((c) => canTakeComment(c) && (!localOnly || !!c.local))

/** 다른 대화로 넘긴 대화면 넘겨받은 대화 */
function heir(rows: readonly ChatRow[], id: string | undefined): ChatRow | undefined {
  const c = rows.find((x) => x.id === id)
  return c?.handedTo ? rows.find((x) => x.id === c.handedTo) : c
}

/** 보관한 대화를 아직 받지 못한 목록(partial)으로는 처음 받을 대화를 정할 수 없나: 노트를 만든 대화나 그것을 넘겨받은 대화가 아직 없다 */
export const receiverUnsure = (rows: readonly ChatRow[], known: NoteChats): boolean => !!known.made && !heir(rows, known.made)

/**
 * 처음 받을 대화 (사용자 결정): 노트를 만든 대화 → 없거나 지웠으면 그 노트의 댓글로 연 대화 → 주 대화 → 주 대화가 바쁘거나 아직 열지 않았으면 새 대화.
 * 만든 대화가 보관돼 있어도 주 대화가 받는다. why = 만든 대화가 아닌 까닭 한 줄
 */
export function firstReceiver(rows: readonly ChatRow[], tg: EditTarget, known: NoteChats, localOnly = false): { chat?: ChatRow; why?: string } {
  const can = takers(rows, localOnly), made = heir(rows, known.made)
  const own = can.find((c) => c.id === made?.id)
  if (own) return { chat: own }
  const talk = can.find((c) => c.id === known.talk)
  if (talk) return { chat: talk }
  const main = can.find((c) => c.main && c.rid === ridOf(tg))
  if (!main) return { why: t('주 대화가 없어 새 대화가 받습니다.', 'There is no main conversation, so a new one takes it.') }
  if (main.unopened) return { why: t('주 대화를 아직 열지 않아 새 대화가 받습니다.', 'The main conversation is not open yet, so a new one takes it.') }
  if (working(main)) return { why: t('주 대화가 일하는 중이라 새 대화가 받습니다.', 'The main conversation is busy, so a new one takes it.') }
  return { chat: main, why: made?.archived
    ? t('이 노트를 만든 대화는 보관돼 있어 주 대화가 받습니다.', 'The conversation that made this note is archived, so the main one takes it.')
    : t('이 노트를 만든 대화가 없어 주 대화가 받습니다.', 'No conversation is known to have made this note, so the main one takes it.') }
}

type Projects = { id: string; title: string }[] | undefined
/** 대화가 있는 곳의 이름: 앱 개발 · 지식 · 프로젝트 이름 */
export const placeName = (rid: string, projects: Projects): string => (rid === APP_RID ? t('앱 개발', 'App development') : projectName(rid, projects))

/** 메뉴의 대화들: 노트를 만든 대화 · 주 대화 · 이 프로젝트 · 다른 대화(최근부터). q = 찾는 말(제목 · 곳 이름) */
export function menuOf(rows: readonly ChatRow[], tg: EditTarget, known: NoteChats, o: { localOnly?: boolean; q?: string; projects?: Projects } = {}): { made?: ChatRow; main?: ChatRow; here: ChatRow[]; others: ChatRow[] } {
  const q = o.q?.trim().toLowerCase() ?? '', rid = ridOf(tg)
  const hit = (c: ChatRow) => !q || `${c.title}\n${placeName(c.rid, o.projects)}`.toLowerCase().includes(q)
  const can = takers(rows, !!o.localOnly).filter(hit).sort((a, b) => b.updated.localeCompare(a.updated))
  const made = can.find((c) => c.id === heir(rows, known.made)?.id)
  const main = can.find((c) => c.main && c.rid === rid && c.id !== made?.id)
  const rest = can.filter((c) => c.id !== made?.id && c.id !== main?.id)
  return { ...(made && { made }), ...(main && { main }), here: rest.filter((c) => c.rid === rid), others: rest.filter((c) => c.rid !== rid) }
}

/** 이 노트를 고치지 못하고 답만 하는 대화면 그 까닭 */
export function answerOnly(c: ChatRow, tg: EditTarget, projects: Projects): string | undefined {
  if (canEditNote(c, tg)) return undefined
  const place = placeName(c.rid, projects)
  return c.rid === ridOf(tg) ? t('읽기만 하는 대화입니다. 답만 하고 이 노트는 고치지 않습니다.', 'This conversation only reads. It answers and does not change this note.')
    : t(`${place} 대화입니다. 답만 하고 이 노트는 고치지 않습니다.`, `This is a conversation of ${place}. It answers and does not change this note.`)
}

const HOUR = 3_600_000
/** 앞 내용의 캐시가 남아 있지 않을 만큼 쉰 시간 */
export const restedMs = (c: ChatRow, now = Date.now()): number => { const ms = working(c) || c.live || c.unopened ? 0 : now - Date.parse(c.updated); return ms > HOUR ? ms : 0 }
/** 오래 쉰 대화의 안내 (사용자 결정: 알리기만 하고 앱이 바꾸지 않는다). used = 그 대화의 맥락 크기, 아직 모르면 뺀다 */
export function restedLine(ms: number, used?: number): string {
  const h = Math.floor(ms / HOUR), days = Math.floor(h / 24)
  const size = used ? (lang === 'ko' ? `(${used >= 10_000 ? `${Number((used / 10_000).toFixed(1))}만` : used} 토큰)` : ` (${tokensName(used)} tokens)`) : ''
  return days ? t(`${days}일 쉰 대화라 앞 내용${size}을 다시 읽습니다.`, `Idle for ${plural(days, 'day')}: it reads its earlier content${size} again.`)
    : t(`${h}시간 쉰 대화라 앞 내용${size}을 다시 읽습니다.`, `Idle for ${plural(h, 'hour')}: it reads its earlier content${size} again.`)
}
