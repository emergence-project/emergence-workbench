import { useQuery } from '@tanstack/react-query'
import { AgentPage, CENTRAL_PAGE, stateName, useChatList, waitLine } from '../AgentChats'
import { GlobalAgentPanel } from '../AgentSide'
import { stateOf } from '../agentChatGroups'
import { toAnswer } from '../agentSeen'
import { api, APP_RID, CENTRAL_RID, type ChatRow } from '../api'
import { CHATS_PAGE } from '../AgentChatsPage'
import { useCentralId } from '../CentralChat'
import { relativeTime } from '../format'
import { t } from '../i18n'
import { OUTPUTS_PAGE } from '../OutputsInbox'
import { Empty } from '../parts/Empty'
import { usePhone } from '../phoneLayout'
import { chatPlaceName } from '../PlaceMark'
import { qk } from '../queries'
import { go } from '../router'
import { PhoneGroup, PhoneLine } from './lines'
import { PhoneAsks, useOpenAsks } from './PhoneAsks'

/**
 * 폰의 에이전트 탭 (12/26 승인): 답을 기다림 · 일하는 중 · 최근. 줄을 누르면 맥과 같은 대화 화면(말풍선 · 카드 · 입력란)이 열린다.
 * 연구 · 지식 · 공부를 돕는 대화만 보인다: 앱 고치기 대화의 답할 것은 관리 › 피드백에 있다. 허락 카드가 열린 동안만 맨 위 「허락을 기다림」에 함께 보인다 (2027-01-02). 새 대화는 머리줄의 ＋.
 * 맥 폭에서는 예전 그대로(사이드바 목록 + 본문 새 대화).
 */
export function AgentScreen({ id, onSaved, side }: { id?: string; onSaved(m: string): void; side?: { open: boolean; onOpen(): void } }) {
  return usePhone() && !id ? <PhoneChats /> : <AgentPage id={id} onSaved={onSaved} side={side} agent={<GlobalAgentPanel except={id} onSaved={onSaved} />} />
}

/** 최근에 보일 수. 나머지는 「모두 ›」 */
const RECENT = 12

export interface ChatGroups { ask: ChatRow[]; live: ChatRow[]; recent: ChatRow[] }
/** 폰의 세 묶음. 앱 고치기 대화 · 중앙 · 보관한 것은 뺀다 */
export function chatGroups(chats: ChatRow[]): ChatGroups {
  const mine = chats.filter((c) => !c.archived && c.rid !== APP_RID && c.rid !== CENTRAL_RID).sort((a, b) => b.updated.localeCompare(a.updated))
  const ask = mine.filter((c) => toAnswer(c)), rest = mine.filter((c) => !toAnswer(c))
  const live = rest.filter((c) => { const s = stateOf(c); return s === 'live' || s === 'queued' })
  return { ask, live, recent: rest.filter((c) => !live.includes(c)) }
}

export function PhoneChats() {
  const query = useChatList()
  // 중앙 대화가 있으면 그 대화로 (맥의 CentralLine과 같게). CENTRAL_PAGE는 아직 없을 때의 처음 말하는 화면이다
  const central = useCentralId()
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  // 허락 카드가 열린 대화는 맨 위 묶음에 한 번만 (2027-01-02): 앱 고치기 대화의 합치기 카드도 여기서 찾는다
  const cards = useOpenAsks(), { ask: waits, live, recent } = chatGroups(query.data?.chats ?? [])
  const ask = waits.filter((c) => !cards.includes(c))
  const line = (c: ChatRow) => {
    const wait = waitLine(c.waiting), answer = toAnswer(c)
    return <PhoneLine key={c.id} ui="폰 대화 줄" item={c.title} title={c.title} end={answer ? t('답하기', 'Answer') : undefined}
      sub={[chatPlaceName(c.rid, projects), wait || (['live', 'queued'].includes(stateOf(c)) ? stateName(c) : relativeTime(Date.parse(c.updated)))].join(' · ')}
      onClick={() => go({ page: 'agent', id: c.id })} />
  }
  const empty = query.isPending ? t('불러오는 중…', 'Loading…') : query.error ? t(`대화 목록을 불러오지 못했습니다: ${query.error.message}`, `Could not load conversations: ${query.error.message}`)
    : t('아직 대화가 없습니다. 위의 ＋로 시작합니다.', 'No conversations yet. Start one with ＋ above.')
  return (
    <main className="stage full ph-turns" data-ui="폰 대화 목록">
      <PhoneAsks asks={cards} />
      {ask.length > 0 && <PhoneGroup title={t('답을 기다림', 'Waiting for you')} ui="답을 기다리는 대화">{ask.map(line)}</PhoneGroup>}
      {live.length > 0 && <PhoneGroup title={t('일하는 중', 'Working')} ui="일하는 대화">{live.map(line)}</PhoneGroup>}
      {recent.length > 0 && <PhoneGroup title={t('최근', 'Recent')} ui="최근 대화" act={{ label: t('모두', 'All'), onClick: () => go({ page: 'agent', id: CHATS_PAGE }) }}>{recent.slice(0, RECENT).map(line)}</PhoneGroup>}
      {!cards.length && !ask.length && !live.length && !recent.length && <Empty className="ph-empty">{empty}</Empty>}
      {/* 맥의 대화 목록 위에 있는 두 곳: 폰에서도 갈 길을 남긴다 */}
      <PhoneGroup ui="에이전트의 다른 화면">
        <PhoneLine ui="작업물 받은편지함 줄" title={t('작업물 받은편지함', 'Outputs inbox')} sub={t('에이전트가 만든 그림 · 표 · 파일', 'Figures, tables and files made by agents')} onClick={() => go({ page: 'agent', id: OUTPUTS_PAGE })} />
        {(query.data?.app || query.data?.chats.some((c) => c.rid === CENTRAL_RID)) && <PhoneLine ui="중앙 대화 줄" title={t('중앙', 'Central')} sub={t('여러 프로젝트를 함께 보는 대화', 'The conversation that looks across projects')} onClick={() => go({ page: 'agent', id: central ?? CENTRAL_PAGE })} />}
      </PhoneGroup>
    </main>
  )
}
