// 중앙 방 (11/20 사용자 결정 "중앙 = 여럿이 말하는 방", 시안 https://claude.ai/artifact/1e4G2p1cQjgVNSSAZ9RFHr):
// 방 사람의 답(왕관 = 방장) · 방 소식 줄, 방장 글의 이름, 오른쪽 칸의 방 관리, 입력란 @ 메뉴와 「받는 이」
import { Popover } from './parts/Popover'
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { callName, splitCalls, type Call } from './roomCalls'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { mentionsOf, roomName, routeOf, tallyOf } from '@rw/core'
import { ROOM_MAX, type RoomVerdict } from '@rw/core/contract/agentChats'
import { agentChatsApi, type AgentKind, type Chat, type ChatItem, type ModelChoice, type RoomMember, type RoomPerm, type RoomState } from './api'
import { AgentLogo } from './agentLogos'
import { agentsForNew, useAgentKinds, useModels } from './AgentPick'
import type { Settings } from './ChatComposer'
import { MemberError } from './MemberError'
import { MemberModelPick, modelLine } from './ModelPick'
import { PopButton } from './parts/PopButton'
import { isCustomAgent } from './agentKind'
import { MemoText } from './memo'
import { Icon } from './icons'
import { t } from './i18n'
import { qk } from './queries'
import { SideSection } from './SideSection'
import { go } from './router'
import { Segmented } from './parts/Segmented'
import { IconButton, TextButton } from './parts/Button'
import { PickChip } from './parts/PickChip'
import { Tag } from './parts/Tag'

export const PERM_NAME: Record<RoomPerm, string> = { read: t('요약', 'Summary'), talk: t('답변 · 제안', 'Answer · suggest'), edit: t('수정', 'Edit') }
const PERM_TIP: Record<RoomPerm, string> = {
  read: t('부르면 다섯 줄까지 접어서 답합니다. 앱 개선은 제안하지 못합니다', 'Answers in up to five folded lines when called. Cannot suggest app improvements'),
  talk: t('부르면 방에서 답하고, 앱 개선을 카드로 제안합니다. 올리는 것은 내가 정합니다. 파일과 기록은 고치지 못합니다', 'Answers in the room when called and suggests app improvements as cards. You decide what is filed. Cannot change files or records'),
  edit: t('방장: 하위 대화 · 파일 · PR을 맡습니다', 'Host: runs sub-conversations, files and pull requests'),
}
/** 판정 (2단계 11/20, 시안 https://claude.ai/artifact/R88teWLKuf7DgokaYQA61n) */
export const V_NAME: Record<RoomVerdict, string> = { yes: t('맞음', 'Right'), no: t('틀림', 'Wrong'), unsure: t('모름', 'Unsure') }
/** 한 차례 판정의 한 마디: 일치 · 맞음 2/2, 엇갈림 · 맞음 1 · 틀림 1 */
export function tallyText(votes: RoomVerdict[]): { text: string; split: boolean } | undefined {
  const r = tallyOf(votes)
  if (!r) return undefined
  if (r.agree) return { text: t(`일치 · ${V_NAME[r.top]} ${r.count}/${r.total}`, `Agree · ${V_NAME[r.top]} ${r.count}/${r.total}`), split: false }
  const parts = (['yes', 'no', 'unsure'] as const).filter((v) => votes.includes(v)).map((v) => `${V_NAME[v]} ${votes.filter((x) => x === v).length}`)
  return { text: `${t('엇갈림', 'Split')} · ${parts.join(' · ')}`, split: true }
}
const NEXT_STEP = t('수정 넘기기는 다음 단계입니다. 지금은 방장(Claude)만 수정합니다', 'Handing over edit comes next. For now only the host (Claude) edits')

/** 서버 맥의 앱이 옛 판이면 방에 log가 없다(대화를 서버에서): 없는 칸을 채워 화면이 죽지 않게 (11/21 맥북의 빈 화면) */
export const roomOf = (room: RoomState | undefined): RoomState | undefined => room && { ...room, log: room.log ?? { total: 0, flipped: 0, recent: [] } }
export const useRoom = (): RoomState | undefined => roomOf(useQuery({ queryKey: qk.agentCentral, queryFn: () => agentChatsApi.central() }).data?.room)

/** 왕관 (방장 = 수정을 가진 사람, 무채색) */
export const Crown = () => <svg className="room-crown" viewBox="0 0 16 12" role="img" aria-label={t('방장', 'Host')}><path d="M1 3l3.5 3L8 1l3.5 5L15 3l-1.5 8h-11z" /></svg>

/** 판정 모음: 의견이 갈리면 주의 태그, 아니면 상태 태그 */
export function TallyChip({ split, ...p }: ComponentProps<'span'> & { split: boolean }) {
  return <Tag caution={split} {...p} className="verdict-tag" />
}

/** 이름 하나: 로고 · (방장이면 왕관) · 이름 */
export function Who({ agent, host, perm }: { agent: AgentKind; host?: boolean; perm?: RoomPerm }) {
  return <span className="room-who"><AgentLogo agent={agent} />{host && <Crown />}<b>{roomName(agent)}</b>{perm && <span className="room-perm" title={PERM_TIP[perm]}>{perm === 'edit' && Icon.pencil}{PERM_NAME[perm]}</span>}</span>
}

function useRoomChange(onError?: (m: string) => void) {
  const client = useQueryClient()
  return async (run: () => Promise<RoomState>) => {
    try { await run(); await client.invalidateQueries({ queryKey: qk.agentChatLists }) } catch (e) { onError?.(e instanceof Error ? e.message : String(e)) }
  }
}

/** 초대 메뉴: 방에 없는 에이전트 (새로 들어올 때 권한은 방 규칙) */
function InviteMenu({ room, onError }: { room: RoomState; onError(m: string): void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const change = useRoomChange(onError)
  // 새 대화와 같은 기준: 기본 제공과 더한 것 (12/14), API 키 없는 Gemini CLI는 빼고 (12/30)
  const left = agentsForNew(useAgentKinds()).filter((a) => !room.members.some((m) => m.agent === a))
  if (!left.length || room.members.length >= ROOM_MAX) return null
  return (
    <span className="ac-pop" ref={box}>
      <TextButton sm className="room-invite" data-ui="방 초대" aria-expanded={open} onClick={() => setOpen(!open)}>{Icon.plus}{t('초대', 'Invite')}</TextButton>
      {open && <Popover anchor={box} onClose={() => setOpen(false)} align="start" role="menu" data-ui="방 초대 메뉴">
        {left.map((a) => <button key={a} role="menuitem" onClick={() => { setOpen(false); void change(() => agentChatsApi.roomInvite(a)) }}><Who agent={a} /> <span className="muted" title={PERM_TIP[room.rules.defaultPerm]}>{PERM_NAME[room.rules.defaultPerm]}</span></button>)}
      </Popover>}
    </span>
  )
}

export function Seg<T extends string | number>({ value, options, name, onPick, ui, disabled }: { value: T; options: { v: T; label: ReactNode; off?: string; /** 마우스를 올리면 보이는 설명 */ tip?: string }[]; name: string; onPick(v: T): void; ui: string; disabled?: string }) {
  return (
    <Segmented small role="radiogroup" aria-label={name} data-ui={ui} title={disabled}>
      {options.map((o) => <button key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} disabled={!!disabled || !!o.off} title={o.off ?? o.tip} onClick={() => value !== o.v && onPick(o.v)}>{o.label}</button>)}
    </Segmented>
  )
}

const sub = (m: RoomMember, host: boolean) => host ? t('방장', 'Host') : m.by === 'host' ? t(`방장이 초대${m.reason ? ` · ${m.reason}` : ''}`, `Invited by the host${m.reason ? ` · ${m.reason}` : ''}`) : t('내가 초대', 'Invited by you')

/** 권한 알약 (12/26 「권한이랑 모델 둘 다 알약으로」): 마우스를 올리면 지금 권한으로 되는 일, 누르면 설명이 붙은 메뉴. off = 바꿀 수 없는 까닭(방장) */
function PermPick({ value, options, name, ui, off, onPick }: { value: RoomPerm; options: readonly RoomPerm[]; name: string; ui: string; off?: string; onPick(p: RoomPerm): void }) {
  if (off) return <button className="ac-pop-btn pill" data-ui={ui} disabled title={`${PERM_TIP[value]}. ${off}`}><span className="ac-pop-text">{PERM_NAME[value]}</span></button>
  return (
    <PopButton pill down wide longTip ui={ui} tip={`${name}: ${PERM_NAME[value]}. ${PERM_TIP[value]}`} label={<><span className="ac-pop-text">{PERM_NAME[value]}</span><span aria-hidden>▾</span></>}>
      {(close) => options.map((p) => (
        <button key={p} role="menuitemradio" aria-checked={value === p} className={value === p ? 'on' : ''} disabled={p === 'edit'} onClick={() => { close(); if (p !== value) onPick(p) }}>
          <span className="ac-pop-check" aria-hidden>{value === p ? Icon.check : null}</span>
          <span className="ac-pop-what"><span>{PERM_NAME[p]}</span><span className="muted">{p === 'edit' ? NEXT_STEP : PERM_TIP[p]}</span></span>
        </button>
      ))}
    </PopButton>
  )
}

/** 오른쪽 칸의 방 관리: 사람마다 권한 · 모델 · 내보내기, 방 규칙. chat = 중앙 대화 (방장의 모델은 이 대화의 설정이라 입력란과 같은 값이다) */
export function RoomManage({ chat }: { chat: Chat }) {
  const room = useRoom()
  const client = useQueryClient()
  const [fail, setFail] = useState<string | null>(null)
  const change = useRoomChange(setFail)
  if (!room) return null
  const pickModel = (m: RoomMember) => (s: Partial<Settings>) => {
    const pick = { ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }) }
    setFail(null)
    if (m.agent !== room.host) return void change(() => agentChatsApi.roomModel(m.agent, pick))
    agentChatsApi.settings(chat.id, pick).then((c) => client.setQueryData(qk.agentChat(chat.id), c)).catch((e: Error) => setFail(e.message))
  }
  return (
    // 확장 칸 「단체방 · 토론」의 첫 절 (12/31 사용자 결정, 그 전에는 「이 대화」 칸과 머리 아래 방 사람 줄)
    <section data-ui="에이전트 관리">
      <h3>{t('참가와 권한', 'Members and permissions')} <span className="muted">{t(`${room.members.length}명 · 나 빼고 ${ROOM_MAX}명까지`, `${room.members.length} · up to ${ROOM_MAX} besides you`)}</span></h3>
      <div className="room-list">
        {room.members.map((m) => {
          const host = m.agent === room.host
          return (
            <div key={m.agent} className="room-row" data-ui="방 관리 사람" data-ui-item={roomName(m.agent)} title={sub(m, host)}>
              <Who agent={m.agent} host={host} />
              <PermPick value={m.perm} options={['read', 'talk', 'edit']} name={t('권한', 'Permission')} ui="방 사람 권한" off={host ? NEXT_STEP : undefined} onPick={(p) => void change(() => agentChatsApi.roomPerm(m.agent, p))} />
              <MemberModelPick settings={{ agent: m.agent, trust: 'read', ...(host ? { model: chat.model, effort: chat.effort } : { model: m.model ?? 'default', effort: m.effort ?? 'medium' }) }} onSettings={pickModel(m)} />
              {host ? <span className="room-x" /> : <IconButton sm className="room-x" data-ui="방에서 내보내기" data-tip={t('방에서 내보내기', 'Remove from the room')} aria-label={t('방에서 내보내기', 'Remove from the room')} onClick={() => void change(() => agentChatsApi.roomRemove(m.agent))}>{Icon.x}</IconButton>}
              {m.by === 'host' && m.reason && <span className="muted room-sub">{t('방장이 초대', 'Invited by the host')} · {m.reason}</span>}
            </div>
          )
        })}
      </div>
      <InviteMenu room={room} onError={setFail} />
      <div className="room-rules" data-ui="방 규칙">
        <label className="room-rule"><span>{t('방장이 초대 (요약 · 답변 · 제안까지)', 'Host may invite (summary, answer · suggest)')}</span><input type="checkbox" checked={room.rules.hostInvite} onChange={(e) => void change(() => agentChatsApi.roomRules({ hostInvite: e.target.checked }))} /></label>
        <div className="room-rule"><span>{t('새로 들어올 때 권한', 'Permission for newcomers')}</span><PermPick value={room.rules.defaultPerm} options={['read', 'talk']} name={t('새로 들어올 때 권한', 'Permission for newcomers')} ui="방 기본 권한" onPick={(p) => { if (p !== 'edit') void change(() => agentChatsApi.roomRules({ defaultPerm: p })) }} /></div>
        <div className="room-rule"><span>{t('방장이 한 번에 부르는 수', 'Host calls at once')}</span><Seg value={room.rules.callMax} name={t('방장이 한 번에 부르는 수', 'Host calls at once')} ui="방장 부르기 한도" onPick={(n) => void change(() => agentChatsApi.roomRules({ callMax: n }))} options={[1, 2, 3].map((n) => ({ v: n, label: String(n) }))} /></div>
      </div>
      {fail && <span className="error-text ac-hint">{fail}</span>}
    </section>
  )
}

type MemberAnswer = Extract<ChatItem, { kind: 'member' }>
/** 답 옆의 모델 글 (12/26): 실행 프로그램이 알린 모델만 쓴 모델로 적는다. 알리지 않았으면 「모델 확인 불가」이고, 설정한 모델은 따로 적는다 */
export function answerModel(it: Pick<MemberAnswer, 'used' | 'set'>, models: ModelChoice[]): string {
  if (it.used) return modelLine(it.used.model, it.used.effort, models)
  const no = t('모델 확인 불가', 'Model unknown')
  return it.set ? `${no} · ${t('설정', 'set to')}: ${modelLine(it.set.model, it.set.effort, models)}` : no
}
function AnswerModel({ it }: { it: MemberAnswer }) {
  const text = answerModel(it, useModels(it.by))
  return <span className="muted" data-ui="답한 모델" title={it.used ? t(`${text} (${roomName(it.by)} 실행 프로그램이 알린 모델)`, `${text} (as reported by the ${roomName(it.by)} program)`) : text}>{text}</span>
}

/** 답을 부를 때의 권한 (12/26): 지금 권한이 아니라 답에 남은 것으로 읽는다. 참가자의 권한은 요약 · 답변과 제안 둘뿐이고, 요약으로 부른 답에만 fold가 남는다.
 * 수정을 다른 에이전트에게 넘기게 되면 답에 권한을 따로 남겨야 한다 */
export const answerPerm = (it: Pick<MemberAnswer, 'fold'>): RoomPerm => it.fold ? 'read' : 'talk'

/** 방 사람의 답 (사용자가 @로 불렀거나 방장이 물었을 때). 읽기만 사람은 접힌 요약 */
export function MemberItem({ it }: { it: MemberAnswer }) {
  const change = useRoomChange()
  const body = it.text ? <MemoText text={it.text} /> : it.error ? <MemberError agent={it.by} error={it.error} /> : <span className="muted">{t('답하는 중…', 'Answering…')} <TextButton sm data-ui="참가자 멈추기" data-tip={t('이 참가자의 답만 멈춥니다', 'Stops only this member')} onClick={() => void change(() => agentChatsApi.roomStop(it.by))}>{t('멈추기', 'Stop')}</TextButton></span>
  return (
    <li className="room-member" data-ui="방 사람 답" title={new Date(it.at).toLocaleString()}>
      <div className="room-member-h"><Who agent={it.by} perm={answerPerm(it)} />{(it.text || it.used) && <AnswerModel it={it} />}{it.from === 'host' && <span className="muted room-asked" data-ui="방장의 물음" title={it.q?.trim()}>{t('방장이 물음', 'Asked by the host')}{it.q ? ` · ${it.q.split('\n')[0]}` : ''}</span>}
        {it.prev && it.verdict && <span className="verdict-stance" data-ui="입장 바꿈">{t(`입장 바꿈 · 앞 차례 ${V_NAME[it.prev]} → ${V_NAME[it.verdict]}`, `Changed stance · ${V_NAME[it.prev]} → ${V_NAME[it.verdict]}`)}</span>}
        {it.verdict && <Tag className="verdict-tag" data-ui="판정">{t('판정', 'Verdict')} · {V_NAME[it.verdict]}</Tag>}</div>
      {it.fold && it.text ? <details><summary className="muted">{t('요약 펼치기', 'Show summary')}</summary>{body}</details> : body}
    </li>
  )
}

/** 방 소식 한 줄: 초대 · 내보내기 · 권한 · 규칙. 방장이 초대한 사람은 ×로 바로 내보낸다 */
export function RoomItem({ it }: { it: Extract<ChatItem, { kind: 'room' }> }) {
  const room = useRoom()
  const change = useRoomChange()
  const actor = it.by === 'host' ? (room ? roomName(room.host) : t('방장', 'Host')) : t('내가', 'I')
  const who = it.agent ? roomName(it.agent) : ''
  const what = it.act === 'invite' ? t(`${who}를 「${PERM_NAME[it.perm ?? 'talk']}」으로 초대`, `invited ${who} (${PERM_NAME[it.perm ?? 'talk']})`)
    : it.act === 'remove' ? t(`${who}를 내보냄`, `removed ${who}`)
      : it.act === 'perm' ? t(`${who}의 권한을 「${PERM_NAME[it.perm ?? 'talk']}」으로`, `set ${who} to ${PERM_NAME[it.perm ?? 'talk']}`)
        : t('방 규칙을 바꿈', 'changed the room rules')
  const removable = it.by === 'host' && it.act === 'invite' && it.agent && room?.members.some((m) => m.agent === it.agent && m.by === 'host')
  return (
    <li className="ac-note room-note" data-ui="방 소식" title={new Date(it.at).toLocaleString()}>
      <span>{it.by === 'host' && <Crown />}{t(`${actor}${it.by === 'host' ? '가' : ''} ${what}`, `${actor} ${what}`)}{it.reason && <span className="muted"> · {t('이유', 'Reason')}: {it.reason}</span>}</span>
      {removable && <IconButton sm data-ui="방장 초대 빼기" data-tip={t('방에서 내보내기', 'Remove from the room')} aria-label={t('방에서 내보내기', 'Remove from the room')} onClick={() => void change(() => agentChatsApi.roomRemove(it.agent!))}>{Icon.x}</IconButton>}
    </li>
  )
}

/** 방장 글 앞의 이름: 사용자 말 · 방 사람 답 다음 첫 방장 글에만 */
export function HostWho({ votes = [] }: { votes?: RoomVerdict[] }) {
  const room = useRoom()
  const tally = votes.length >= 2 ? tallyText(votes) : undefined
  return room ? <div className="room-member-h"><Who agent={room.host} host perm="edit" />{tally && <><span className="muted">{t('정리', 'Summary')}</span><TallyChip split={tally.split} data-ui="판정 모음">{tally.text}</TallyChip></>}</div> : null
}
/** 방장 이름을 그릴 자리면 바로 앞 차례(사용자 말 뒤)의 방 사람 판정들, 아니면 false */
export function hostWhoAt(items: { kind: string; item?: ChatItem }[], i: number): false | RoomVerdict[] {
  const it = items[i]?.item
  if (it?.kind !== 'text' || it.sub) return false
  const votes: RoomVerdict[] = []
  let seen = false
  for (let j = i - 1; j >= 0; j--) {
    const x = items[j]!.item
    if (!x) continue
    if (x.kind === 'text' && !x.sub) return seen ? votes.reverse() : false
    if (x.kind === 'member') { seen = true; if (x.verdict && !x.from) votes.push(x.verdict) }
    if (x.kind === 'user') return votes.reverse()
  }
  return votes.reverse()
}

/** 오른쪽 사이드바 판정 기록 (2단계): 여럿을 부른 차례의 판정 · 「뒤집힘 표시」 · 뒤집힌 비율 */
export function VerdictLog() {
  const room = useRoom()
  const change = useRoomChange()
  const [all, setAll] = useState(false)
  if (!room) return null
  const { total, flipped, recent } = room.log, title = t('토론 기록', 'Debate log')
  if (!total) return <SideSection title={title} ui="판정 기록"><span className="muted ac-hint">{t('아직 토론 기록이 없습니다', 'No debates logged yet')}</span></SideSection>
  const shown = all ? recent : recent.slice(0, 3)
  return (
    <SideSection title={title} ui="판정 기록" aside={<span className="cb-counts">{t(`${total}번 · 나중에 뒤집힘 ${flipped}`, `${total} · flipped later ${flipped}`)}{total ? ` (${Math.round((flipped / total) * 100)}%)` : ''}</span>}>
      <div className="verdict-log">
        {shown.map((e) => {
          const tally = tallyText(e.votes.map((x) => x.v))
          return (
            <div key={e.at} className="verdict-row" data-ui="판정 기록 줄" title={e.votes.map((x) => `${roomName(x.agent)} ${V_NAME[x.v]}`).join(' · ')}>
              {e.chat ? <TextButton sm className="verdict-q" data-ui="토론 기록 열기" title={e.line} onClick={() => go({ page: 'agent', id: e.chat })}>{e.q}</TextButton> : <span className="verdict-q">{e.q || t('(물음 없음)', '(no question)')}</span>}
              <span className="verdict-when">{new Date(e.at).toLocaleDateString()}</span>
              <span className={`verdict-res${tally?.split ? ' split' : ''}`}>{tally?.text} · {e.mode === 'debate' ? t(`토론 · ${e.asks === undefined ? `비판 ${e.rounds ?? 0}번` : `물음 ${e.asks}번`}${e.changed ? ` · 바꿈 ${e.changed}` : ''}`, `Debate · ${e.asks ?? e.rounds ?? 0} rounds${e.changed ? ` · ${e.changed} changed` : ''}`) : t('각자 답', 'Answer alone')}</span>
              {e.flipped
                ? <PickChip small on className="verdict-flip" data-ui="뒤집힘 지우기" data-tip={t('뒤집힘 표시를 지웁니다', 'Clear the flipped mark')} onClick={() => void change(() => agentChatsApi.roomVerdictFlip(e.at, false))}>{t('나중에 뒤집힘', 'Flipped later')}</PickChip>
                : <TextButton sm data-ui="뒤집힘 표시" data-tip={t('이 판정이 나중에 틀린 것으로 드러났을 때 누릅니다', 'Mark when this verdict later turned out wrong')} onClick={() => void change(() => agentChatsApi.roomVerdictFlip(e.at, true))}>{t('뒤집힘 표시', 'Mark flipped')}</TextButton>}
            </div>
          )
        })}
      </div>
      {recent.length > 3 && <TextButton className="ac-hint" data-ui="판정 기록 펼치기" onClick={() => setAll(!all)}>{all ? t('접기', 'Show less') : t('모두 보기 ›', 'Show all ›')}</TextButton>}
    </SideSection>
  )
}

/** 부른 사람 한 명의 모델 · 노력 알약 (12/31): 「참가와 권한」의 알약과 같은 값이라 고르면 다음 부름에도 쓴다. 방장의 모델은 입력란 아래 줄의 것이라 없다 */
function CalledModel({ agent, name, held, onPicked, onFail }: { agent: AgentKind; name?: string; held?: { open: boolean; set(open: boolean): void }; onPicked?(): void; onFail(m: string): void }) {
  const m = useRoom()?.members.find((x) => x.agent === agent)
  const change = useRoomChange(onFail)
  if (!m) return null
  return <MemberModelPick called={name} held={held} settings={{ agent, trust: 'read', model: m.model ?? 'default', effort: m.effort ?? 'medium' }}
    onSettings={(s) => { void change(() => agentChatsApi.roomModel(agent, { ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }) })); onPicked?.() }} />
}

/** 부른 이름의 칩 하나 (누르지 않음): 보낸 말, 모델을 여기서 고르지 않는 방장과 「모두」 */
const CalledName = ({ call }: { call: Call }) => <span className="record-called" data-ui="부른 에이전트">{call !== 'all' && <AgentLogo agent={call} />}{callName(call)}</span>

/** 입력란 맨 앞의 부른 이름 칩 (12/31 사용자 결정 「@codex 자체가 칩으로」). 하나면 글 첫 줄 앞에(폭을 알려 글을 들여 쓴다), 여럿이면 글 위 한 줄에 둔다. hide = 글이 굴러 첫 줄이 보이지 않는다 */
export function CallChips({ calls, open, setOpen, hide, onWidth, onPicked, onFail }: { calls: Call[]; open: Call | null; setOpen(c: Call | null): void; hide: boolean; onWidth(w: number): void; onPicked(): void; onFail(m: string): void }) {
  const box = useRef<HTMLSpanElement>(null), host = useRoom()?.host, many = calls.length > 1
  // 칩을 놓은 뒤에 메뉴를 연다: 함께 그리면 메뉴가 기준 자리를 몰라 잠깐 보이지 않는다 (화면에 그리기 전에 끝난다)
  const [placed, setPlaced] = useState<Call[]>([])
  useLayoutEffect(() => setPlaced(calls), [calls])
  useLayoutEffect(() => {
    const el = box.current
    if (!el || many) { onWidth(0); return }
    const measure = () => onWidth(el.offsetWidth)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => { watch.disconnect(); onWidth(0) }
  }, [many]) // eslint-disable-line react-hooks/exhaustive-deps -- onWidth는 그릴 때마다 새것
  return <span ref={box} className={`record-agent-pill room-calls${many ? ' many' : ''}`} data-ui="부른 이름" style={hide && !many ? { visibility: 'hidden' } : undefined}>
    {calls.map((c) => c === 'all' || c === host ? <CalledName key={c} call={c} />
      : <CalledModel key={c} agent={c} name={callName(c)} held={{ open: open === c && placed.includes(c), set: (v) => setOpen(v ? c : null) }} onPicked={onPicked} onFail={onFail} />)}
  </span>
}

/** 중앙에서 보낸 내 말: 맨 앞의 @이름은 입력란과 같은 칩으로. 방이 꺼져 있으면 글 그대로 */
export function SaidInRoom({ text }: { text: string }) {
  const room = useRoom()
  const { calls, body } = room ? splitCalls(text, [...new Set<AgentKind>(['claude-code', 'codex', 'gemini', ...room.members.map((m) => m.agent)])]) : { calls: [], body: text }
  if (!calls.length) return <MemoText text={text} />
  return <div className="record-called-row room-said">{calls.map((c) => <CalledName key={c} call={c} />)}{body.trim() && <MemoText text={body} />}</div>
}

/** 입력란: @ 메뉴 맨 위의 방 사람과 「모두」, 아래 「받는 이」 */
export type ComposerRoom = { people: { label: string; meta: string; aka?: string; /** 고르면 글자 대신 칩으로 */ call?: Call }[]; /** 부른 이름을 칩으로 보이는 입력란(중앙)에서 부를 수 있는 에이전트와, 고르면 모델 메뉴를 열지 않는 방장 */ chips?: { known: AgentKind[]; host: AgentKind }; /** 이 글일 때만 @ 메뉴에 people을 보인다 (없으면 늘) */ when?(text: string): boolean; /** calls = 이미 칩으로 보이는 이름 */ hint(text: string, calls: Call[], onFail: (m: string) => void): ReactNode; /** 설정(권한 · 모델 · 생각) 없이 (토론) */ plain?: boolean; /** / 메뉴 맨 위에 더할 명령 */ commands?: { cmd: string; label: string; text: string; send?: boolean }[] }
const DEBATE_COMMAND = { cmd: t('/토론', '/debate'), label: t('사회자가 여럿에게 물어 답 찾기 · 따로 연 대화에서 (/토론 물음 @Codex @Gemini)', 'A moderator questions several agents to find an answer, in a separate conversation (/debate question @Codex @Gemini)'), text: t('/토론 ', '/debate ') }
/** 서버 agentDebate.ts의 OPEN과 같은 꼴 */
const isDebate = (text: string) => /^\s*\/(토론|debate)(?=\s|$)/i.test(text)

/** 중앙이 아닌 대화의 입력란 (명세 168): / 메뉴의 /토론, 그렇게 쓰기 시작하면 @ 메뉴의 참가자와 「토론에 참가」. 단체방 · 토론이 꺼져 있으면 없다 */
export function useComposerDebate(on: boolean): ComposerRoom | undefined {
  const room = useRoom(), kinds = useAgentKinds()
  if (!on || !room) return undefined
  const custom = (kinds ?? []).map((k) => k.id).filter(isCustomAgent), known = [...room.members.map((m) => m.agent), ...custom]
  const others = room.members.map((m) => m.agent).filter((a) => a !== room.host)
  const usual = others.length === 1 ? [...others, room.host] : others
  return {
    people: [...new Set([...agentsForNew(kinds), ...room.members.map((m) => m.agent)])].map((a) => ({ label: roomName(a), meta: t('토론 참가자', 'Debate participant') })),
    when: isDebate, commands: [DEBATE_COMMAND],
    hint: (text) => {
      if (!isDebate(text)) return null
      const named = mentionsOf(text, known).flatMap((a) => (a === 'all' ? [] : [a]))
      return <span className="room-to" data-ui="받는 이">{t('토론에 참가', 'In the debate')}{(named.length ? named : usual).map((a) => <Who key={a} agent={a} />)}<span className="muted">· {t('이 대화의 요청 · 변경사항 · 마지막 답이 함께 갑니다', "This conversation's requests, changes and latest answer go along")}</span></span>
    },
  }
}

export function useComposerRoom(on: boolean): ComposerRoom | undefined {
  const room = useRoom()
  if (!on || !room) return undefined
  const others = room.members.filter((m) => m.agent !== room.host)
  return {
    chips: { known: room.members.map((m) => m.agent), host: room.host },
    people: [...room.members.map((m) => ({ label: roomName(m.agent), call: m.agent, meta: `${m.agent === room.host ? `${t('방장', 'Host')} · ` : ''}${PERM_NAME[m.perm]}` })), ...(others.length ? [{ label: t('모두', 'all'), call: 'all' as const, aka: t('all', '모두'), meta: t('방 전체 · 방장이 마지막에 정리 · @all도 같음', 'Everyone · host sums up last') }] : [])],
    commands: [DEBATE_COMMAND],
    hint: (text, calls, onFail) => {
      const r = routeOf(text, room), to = [...r.others, ...(r.host ? [room.host] : [])]
      // 한 명이고 그 이름이 칩으로 보이면 같은 말을 두 번 하지 않는다 (12/31)
      if (to.length === 1 && calls.length === 1 && calls[0] === to[0]) return null
      return <span className="room-to" data-ui="받는 이">{t('받는 이', 'To')}{r.others.map((a) => <span key={a} className="room-to-one"><Who agent={a} />{!calls.includes(a) && <CalledModel agent={a} onFail={onFail} />}</span>)}{r.host && <Who agent={room.host} host />}{r.others.length >= 2 && <span data-tip={t('서로의 답을 보지 않고 동시에 답합니다. 서로의 답을 따지게 하려면 /토론', 'They answer at once without seeing each other. To have them question each other, use /debate')}>· {t('각자 답', 'answer alone')}</span>}</span>
    },
  }
}
