/**
 * 지침 제안 카드 (명세 126 2단계, 서버 agentGuideCard.ts, 12/23 사용자가 고른 시안 A): 에이전트가 바꾸자는 지침의 바뀐 줄을 처음부터 보인다.
 * 단추는 거절 · 승인(「반려」는 이름 사전이 피드백의 「재처리」로 바꾼 말이라, 허락 카드와 같은 「거절」). 승인해야 파일에 들어가고, 그새 파일이 바뀌었으면 넣지 않는다. 잠긴 지침은 승인한 한 번만 들어가고 잠금은 남는다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { APP_RID, type Chat, type ChatItem } from './api'
import { answerGuideCard } from './api/agentGuideCard'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { CardLabel } from './parts/Card'
import { Tag } from './parts/Tag'

export type GuideCardItem = Extract<ChatItem, { kind: 'guide' }>

/** 아직 답할 지침 제안 카드 */
export const guideCardPending = (it: ChatItem): it is GuideCardItem => it.kind === 'guide' && !it.answer

/** 계약의 COMMON_GUIDE와 같은 값 (값을 가져오면 화면 번들에 zod가 들어간다) */
const COMMON = 'common'
const nameOf = (file: string) => file === COMMON ? t('공통 규칙', 'Common rules') : file
const linkOf = (rid: string, file: string) => file === COMMON ? href({ page: 'settings', part: 'agents', sub: 'rules' })
  : rid === APP_RID ? href({ page: 'docs', view: 'doc', id: file }) : href({ page: 'file', rid, path: file })
/** 앱 고치기 대화의 카드는 앱 문서를 바꾼다 (12/27) */
const askOf = (rid: string) => rid === APP_RID ? t('앱 문서를 바꿀까요?', 'Change the app document?') : t('지침을 바꿀까요?', 'Change the guidance?')
const linesOf = (s: string) => s ? s.split('\n') : []

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 (SendCardSpot과 같은 꼴) */
export function GuideCardSpot({ rid, it }: { rid: string; it: GuideCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{askOf(rid)} · {nameOf(it.guide.file)}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 내용 상자: 바뀔 파일 한 줄(누르면 연다)과 바뀐 줄. 길면 상자 안에서 내린다 */
function Changes({ rid, guide }: { rid: string; guide: GuideCardItem['guide'] }) {
  const rows = guide.parts.map((p) => ({ del: linesOf(p.old), add: linesOf(p.new) }))
  const count = (k: 'del' | 'add') => rows.reduce((n, r) => n + r[k].length, 0)
  const line = (k: 'del' | 'add', s: string, i: number) => (
    <div key={`${k}${i}`} className={`kcard-diff-${k}`}>
      <span className="kcard-diff-sign" role="img" aria-label={k === 'del' ? t('지울 줄', 'Line to remove') : t('새 줄', 'New line')}>{k === 'del' ? '−' : '+'}</span>
      <div className="ac-guide-line">{s || ' '}</div>
    </div>
  )
  const app = rid === APP_RID
  return (
    <AskBox label={app ? t('바뀔 글', 'Text to change') : t('바뀔 지침', 'Guidance to change')} ui="바뀔 지침">
      <div className="ac-guide-file">
        <a data-ui="바뀔 지침 열기" href={linkOf(rid, guide.file)}>{guide.file === COMMON ? nameOf(guide.file) : <code>{guide.file}</code>}</a>
        <span className="sp" />
        {guide.locked && <Tag>{app ? t('잠긴 글', 'Locked text') : t('잠긴 지침', 'Locked guidance')}</Tag>}
        <span className="muted">+{count('add')} −{count('del')}</span>
      </div>
      <div className="ac-guide-diff">
        {rows.map((r, i) => <div key={i} className="kcard-diff" data-ui="지침의 바뀐 줄">{r.del.map((s, n) => line('del', s, n))}{r.add.map((s, n) => line('add', s, n))}</div>)}
      </div>
      {guide.locked && <p className="muted ac-guide-hint">{t('승인하면 이번 한 번만 들어가고, 잠금은 그대로 남습니다.', 'If you approve, only this change is written. The lock stays.')}</p>}
    </AskBox>
  )
}

const doneLabel = (rid: string, it: GuideCardItem) => it.answer === 'applied'
  ? rid === APP_RID ? t('승인함 · 진행은 글에서 보기', 'Approved · see the progress on the document') : it.unpushed ? t('지침에 넣음 · GitHub에는 아직', 'Added to the guidance · not on GitHub yet') : t('지침에 넣음', 'Added to the guidance')
  : it.answer === 'stale' ? t('그새 파일이 바뀌어 넣지 않음', 'Not added: the file changed in the meantime')
    : t('거절함', 'Declined')

export function GuideCard({ chat, it, onError, dock, pager }: { chat: Chat; it: GuideCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = (answer: 'approve' | 'reject') => async () => {
    setBusy(true)
    try {
      client.setQueryData(qk.agentChat(chat.id), await answerGuideCard(chat.id, it.id, answer))
      if (answer === 'approve') void client.invalidateQueries({ queryKey: it.guide.file === COMMON ? qk.commonRules : chat.rid === APP_RID ? qk.appDocs : qk.guide(chat.rid, it.guide.file) })
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  if (it.answer) {
    return (
      <AskFrame dock={dock} kind="permit" done ui="지침 제안 카드" className="ac-fbcard"
        top={<><CardLabel>{doneLabel(chat.rid, it)}</CardLabel><a className="kcard-m" data-ui="바뀔 지침 열기" href={linkOf(chat.rid, it.guide.file)}>{nameOf(it.guide.file)}</a></>} />
    )
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="지침 제안 카드" className="ac-fbcard"
      top={<AskHead kind="offer" q={askOf(chat.rid)} pager={pager} />}>
      {it.guide.why && <AskWhy>{it.guide.why}</AskWhy>}
      <Changes rid={chat.rid} guide={it.guide} />
      <Choices busy={busy} choices={[
        { label: t('승인', 'Approve'), ui: '지침 제안 승인', run: () => void run('approve')() },
        { label: t('거절', 'Decline'), ui: '지침 제안 거절', run: () => void run('reject')() },
      ]} />
    </AskFrame>
  )
}
