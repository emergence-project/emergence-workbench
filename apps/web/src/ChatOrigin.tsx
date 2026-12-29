// 기본정보의 「종류」(무슨 대화인지)와 「연 곳」(처음 어디서 열렸는지, 12/28 사용자 결정 시안 C: 기호와 이름)
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { api, APP_RID, CENTRAL_RID, DEBATE_RID, type Chat } from './api'
import { useProjects } from './AgentChatParts'
import { oneLineText } from './docPreviewText'
import { t } from './i18n'
import { Icon } from './icons'
import { openRecordBeside } from './openRecord'
import { TextButton } from './parts/Button'
import { ChatMark } from './PlaceMark'
import { useRecords } from './projectQueries'
import { qk } from './queries'
import { recordTitleLabel } from './recordLabels'
import { recordKind } from './recordsPanelHelpers'
import { go } from './router'
import { specName, specRoute } from './specLink'

/** 종류: 무슨 대화인지. 어디서 왔는지는 「연 곳」이 말한다 */
export function chatKindName(c: Pick<Chat, 'rid' | 'screen' | 'feedback' | 'asked' | 'main'>): string {
  if (c.rid === CENTRAL_RID) return t('중앙', 'Central')
  if (c.rid === DEBATE_RID) return t('토론', 'Debate')
  if (c.screen) return t('피드백 검수', 'Feedback screening')
  if (c.feedback) return t('피드백 처리', 'Feedback handling')
  if (c.asked) return { 'run-check': t('독립 검산', 'Independent check'), review: t('증명 검토', 'Proof review'), meaning: t('뜻 점검', 'Meaning check'), proposals: t('제안 검수', 'Proposal screening') }[c.asked.kind]
  if (c.main) return t('프로젝트의 주 대화', 'Main conversation of the project')
  return c.rid === APP_RID ? t('앱 수정 대화', 'App-fixing conversation') : c.rid === LIBRARY_RID ? t('지식 대화', 'Knowledge conversation') : t('프로젝트 대화', 'Project conversation')
}

/** 피드백 키(「2026-12-28 22:27 자리」)의 날짜와 시각 */
const feedbackAt = (key: string) => {
  const m = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(key)
  return m ? `${Number(m[1])}/${Number(m[2])} ${m[3]}` : key
}

/** 연 곳 한 줄: 처음 연 곳 하나만 보인다. 저장된 것이 없는 옛 대화에는 줄이 없다 */
export function ChatOpenedFrom({ chat }: { chat: Chat }) {
  const from = source(chat)
  return from && <><dt>{t('연 곳', 'Opened from')}</dt><dd data-ui="대화를 연 곳">{from}</dd></>
}

function source(chat: Chat): ReactNode {
  // 토론을 부른 대화 (명세 168)
  if (chat.debate?.from) return <MainSource rid={chat.debate.from.rid} id={chat.debate.from.id} title={chat.debate.from.title} tip={t('이 대화에서 토론을 엶', 'The debate was opened here')} />
  if (chat.rid === CENTRAL_RID || chat.rid === DEBATE_RID) return null
  if (chat.feedback) return <FeedbackSource key={chat.feedback} id={chat.feedback} />
  if (chat.record) return <RecordSource chat={chat} record={chat.record} />
  const by = chat.openedBy, app = t('앱이 엶', 'Opened by the app')
  if (chat.screen) return <Origin mark={Icon.spark} name={t('에이전트 제안', 'Agent proposals')} tip={by?.kind === 'user' ? t('직접 엶', 'Opened by you') : by ? app : t('에이전트 제안을 거르는 대화', 'Screens agent proposals')} onClick={() => go({ page: 'feedback', proposals: true })} />
  // 주 대화가 연 대화: 12/28 전에 열었으면 첫 말에만 적혀 있다 (서버 agentTalk.ts openByMain)
  const first = chat.items.find((i) => i.kind === 'user')?.from
  const opener = by?.kind === 'chat' ? by : first?.what === 'open' ? first : undefined
  if (opener) return <MainSource rid={chat.rid} id={opener.id} title={opener.title} />
  if (chat.parent) return <Origin mark={<ChatMark rid={CENTRAL_RID} />} name={t('중앙 대화', 'Central conversation')} tip={t('중앙이 엶', 'Opened by Central')} onClick={() => go({ page: 'agent', id: chat.parent })} />
  if (by?.kind === 'app') {
    const { spec } = by
    return spec ? <Origin mark={Icon.spark} name={specName(spec)} tip={app} onClick={() => go(specRoute(spec))} /> : app
  }
  // 댓글과 앱이 시킨 일(검산 · 검토 · 점검)은 사용자만 연다: 연 쪽을 적기 전의 대화도 안다
  return by || chat.comment || chat.asked ? t('직접 엶', 'Opened by you') : null
}

/** 기호와 이름. 종류와 때는 툴팁에 */
const Origin = ({ mark, name, tip, onClick }: { mark: ReactNode; name: string; tip: string; onClick(): void }) => (
  <TextButton className="ac-origin" data-ui="연 곳 열기" data-tip={tip} aria-label={`${name} (${tip})`} onClick={onClick}><span className="ac-origin-mark">{mark}</span><span className="ac-origin-name">{name}</span> ›</TextButton>
)

function FeedbackSource({ id }: { id: string }) {
  const f = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() }).data?.entries.find((e) => e.key === id)
  const at = `${t('피드백', 'Feedback')} · ${feedbackAt(id)}`
  return <Origin mark={Icon.feedback} name={(f && oneLineText(f.status?.clean ?? f.text)) || at} tip={at} onClick={() => go({ page: 'feedback', key: id })} />
}

function MainSource({ rid, id, title, tip = t('주 대화가 엶', 'Opened by the main conversation') }: { rid: string; id: string; title: string; tip?: string }) {
  return <Origin mark={<ChatMark rid={rid} projects={useProjects()} />} name={title} tip={tip} onClick={() => go({ page: 'agent', id })} />
}

/** 기록에서 시작한 대화: 그 기록이 있는 곳을 대화 옆에 연다. 지운 기록이면 이름만 */
function RecordSource({ chat, record }: { chat: Chat; record: NonNullable<Chat['record']> }) {
  const file = useRecords(chat.rid, true).data?.files.find((f) => f.target === record.target)
  const c = file?.comments.find((x) => x.id === record.id)
  if (!file || !c) return <>{t('기록의 질문 · 지시', 'Record questions and instructions')}</>
  const place = file.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(file.title).replace(/^(노트 |Note: )/, '')
  const kind = recordKind(c) === '지시' ? t('기록의 지시', 'Record instruction') : t('기록의 질문', 'Record question')
  return <Origin mark={Icon.comment} name={oneLineText(c.body) || place} tip={`${kind} · ${place}`} onClick={() => openRecordBeside(chat.rid, file, c.id, chat.id)} />
}
