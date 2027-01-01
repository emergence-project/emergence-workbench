/**
 * 대화의 칸(이 대화 · 링크 · 기록 · 작업 현황 · 변경사항 · 확장)의 내용. 에이전트 화면의 오른쪽 세부 패널과,
 * 대화가 오른쪽에 있을 때의 도구(ChatTools.tsx, 2027-01-01)가 같은 것을 쓴다. 둘레(머리줄 · 폭)는 frame이 정한다
 */
import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { autoCustom } from '@rw/core'
import { agentChatsApi, APP_RID, CENTRAL_RID } from './api'
import { ChatBasic, ChatUsage } from './AgentChatInfo'
import { Changes } from './AgentChanges'
import { useChat } from './AgentChatParts'
import { Overwritten } from './AgentOverwritten'
import { PermTable } from './AgentPermTable'
import { ReviewPane, useReviewers } from './AgentReview'
import { KidChanges, WorkTab } from './AgentSidePanes'
import { RoomManage, VerdictLog } from './CentralRoom'
import { APP_HINT, CUSTOM_NAME, TRUST_NAME } from './ChatComposer'
import { useLinkKinds } from './ChatLinkKinds'
import { ChatRecords, useChatRecords } from './ChatRecords'
import { trustOf } from './chatTrust'
import { cloudLine } from './cloudName'
import { DebatePanel } from './Debate'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { go } from './router'
import { store } from './store'
import { PANE_NAME, SideName, WorkAside, type PaneTab } from './WorkAside'
import { isAgentStep, type Step } from './WorkLog'

/** 칸 하나를 이루는 것: 머리줄의 이름 · 머리줄 오른쪽의 종류 단추(링크) · 내용 */
export interface PaneParts { name: ReactNode; tabs: ReactNode; body: ReactNode }

const column = ({ name, tabs, body }: PaneParts) => <WorkAside><SideName name={name}>{tabs}</SideName>{body}</WorkAside>

const PERM_OPEN_KEY = 'rw-agent-perm-open'
/** 세부 패널: 이 대화(맥락 창 · 기본 정보) · 바뀐 곳(있으면) · 잡은 파일(다른 대화 것도) · 이 대화의 허락 · 하위 에이전트 */
export function WorkColumn({ id, onSaved, tab = 'info', frame = column }: { id: string; onSaved(m: string): void; tab?: PaneTab; frame?(p: PaneParts): ReactNode }) {
  const client = useQueryClient()
  const [permOpen, setPermOpen] = useState(() => store.get<boolean>(PERM_OPEN_KEY, false))
  const setPerm = (v: boolean) => { setPermOpen(v); store.set(PERM_OPEN_KEY, v) }
  const chat = useChat(id).data
  const links = useLinkKinds(chat, tab === 'links'), records = useChatRecords(tab === 'records' ? chat : undefined)
  const reviewers = useReviewers(chat?.agent, !!chat?.local)
  const work = useQuery({ queryKey: qk.agentWork, queryFn: () => agentChatsApi.work() }).data
  if (!chat) return null
  const others = (work?.chats ?? []).filter((c) => c.id !== chat.id && c.rid === chat.rid && c.claims.length)
  const agents = chat.items.filter((i): i is Step => i.kind === 'step' && isAgentStep(i))
  const forget = async (label: string) => client.setQueryData(qk.agentChat(id), await agentChatsApi.forget(id, label))
  const trust = trustOf(chat)
  const hasEdits = chat.items.some((i) => i.kind === 'edit')
  // 모든 대화가 같은 세 칸 (11/30 「구조 통일」, agentPaneTab.ts): 칸 안의 내용만 대화 종류에 맞게
  const central = chat.rid === CENTRAL_RID, debate = !!chat.debate
  const canReview = !chat.machine && reviewers.length > 0
  return frame({
    name: <>{PANE_NAME[tab]}{links?.name}{records && <span className="rs-name-n">{records.count}</span>}</>,
    tabs: links?.tabs,
    body: tab === 'links' ? links?.body : tab === 'records' ? records && <ChatRecords chat={chat} found={records} /> : tab === 'log' ? <><RoomManage chat={chat} /><VerdictLog /></> : tab === 'debate' ? <DebatePanel chat={chat} />
      : tab === 'work' ? <WorkTab chat={chat} onSaved={onSaved} />
        : tab === 'changes' ? (central ? <KidChanges chat={chat} /> : <>
          {hasEdits && !chat.machine && <Changes key={chat.id} chat={chat} onSaved={onSaved} />}
          <Overwritten key={`copies-${chat.id}`} chat={chat} none={hasEdits && !chat.machine ? undefined : <span className="muted ac-hint">{t('아직 변경사항이 없습니다', 'Nothing has changed yet')}</span>} />
          {/* 검토는 고친 것을 읽는 일이라 변경사항 칸 안 (11/30, 예전 「검토」 칸) */}
          {canReview && <section data-ui="변경사항 검토"><h3>{t('검토', 'Review')}</h3><ReviewPane chat={chat} onError={onSaved} /></section>}
        </>)
          : <>
      {/* 기본정보부터 중요한 것 순 (11/30 시안 chat-screen 1절 안 C · 댓글): 기본정보 → 이 대화의 권한 → 사용 중인 파일 → 하위 에이전트 → 모델 · 컨텍스트.
          확장의 참가와 권한은 확장 칸에 있다: 토론은 「토론」 (12/29 사용자 결정), 중앙은 「단체방 · 토론」 (12/31 사용자 결정) */}
      <ChatBasic chat={chat} />
      {!central && !debate && cloudLine(chat) === null && <>
      {/* 권한은 이름 한 줄만, 토글은 「상세 보기」로 펼쳐서 (10/28 21:19 수정 요청) */}
      <section data-ui="이 대화의 허락">
        <h3>{t('이 대화의 권한', 'Permissions here')}</h3>
        <div className="ac-work-row">
          <span className="ac-perm-name">{chat.rid !== APP_RID && autoCustom(chat) ? CUSTOM_NAME : TRUST_NAME[trust]}</span>
          {!!chat.always.length && <span className="muted">{t(`늘 허락 ${chat.always.length}`, `${chat.always.length} always allowed`)}</span>}
          <TextButton sm data-ui="권한 상세 보기" aria-expanded={permOpen} onClick={() => setPerm(!permOpen)}>{permOpen ? t('접기', 'Collapse') : t('상세 보기 ›', 'Details ›')}</TextButton>
        </div>
        {permOpen && (chat.rid === APP_RID ? <span className="muted ac-hint">{APP_HINT[trust]}</span> : <PermTable chat={chat} onSaved={onSaved} />)}
        {permOpen && chat.always.map((a) => (
          <div key={a} className="ac-work-row">
            <span className="ac-file" title={a}>{a}</span><span className="muted">{t('늘', 'Always')}</span>
            <IconButton sm aria-label={t('늘 허락 제거', 'Stop always allowing')} data-tip={t('다시 묻게 합니다', 'Ask again next time')} onClick={() => void forget(a)}>{Icon.x}</IconButton>
          </div>
        ))}
      </section>
      <section data-ui="잡은 파일">
        <h3>{t('사용 중인 파일', 'Claimed files')}</h3>
        {chat.claims.map((f) => <div key={f} className="ac-work-row"><span className="mono ac-file" title={f}>{f}</span><Tag>{t('이 대화', 'This')}</Tag></div>)}
        {others.flatMap((o) => o.claims.map((f) => <div key={`${o.id}${f}`} className="ac-work-row"><span className="mono ac-file muted" title={f}>{f}</span><TextButton sm className="ac-other" title={o.title} onClick={() => go({ page: 'agent', id: o.id })}>{o.title}</TextButton></div>))}
        {!chat.claims.length && !others.length && <span className="muted ac-hint">{t('지금 고치는 파일이 없습니다', 'No file is being changed now')}</span>}
        <span className="muted ac-hint">{t('다른 대화가 사용 중인 파일은 읽기만 합니다', 'Files claimed by another conversation are read only')}</span>
      </section>
      </>}
      {!!agents.length && (
        <section data-ui="하위 에이전트">
          <h3>{t('하위 에이전트', 'Subagents')}</h3>
          {agents.map((s, i) => <div key={i} className="ac-work-row"><span className="ac-file" title={s.summary}>{s.summary}</span></div>)}
        </section>
      )}
      {cloudLine(chat) === null && <ChatUsage chat={chat} />}
          </>,
  })
}
