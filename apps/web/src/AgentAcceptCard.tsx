/**
 * 받기 카드 「피드백으로 받을까요?」 (12/27 피드백 「검수 대화 › 받기」, 서버 agentAcceptCard.ts): 검수 대화가 feedback_accept로 연다.
 * 보고가 모두 골라져 있고, 받지 않을 것은 줄을 눌러 뺀다. 「n건 받기」를 눌러야 고른 것만 피드백이 된다. 뺀 보고는 에이전트 제안에 그대로 남는다.
 * 줄의 틀은 계정 카드(.ac-acct), 네모는 여러 대화 고르기(.ac-pick)의 부품이다. 보고가 많으면 목록만 스크롤하고 단추는 남는다 (.ac-infocard).
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { AcceptCard as AcceptCardItem } from '@rw/core/contract/acceptCard'
import { agentChatsApi, type ChatItem } from './api'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { t } from './i18n'
import { CardLabel } from './parts/Card'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { KIND_NAME, LEVEL_NAME, nameIn, TYPE_NAME } from './reportNames'
import { href } from './router'
import type { RowChat } from './rowChat'

export type { AcceptCardItem }
/** 아직 답할 받기 카드 */
export const acceptCardPending = (it: ChatItem): it is AcceptCardItem => it.kind === 'accept' && !it.answer

const ask = () => t('피드백으로 받을까요?', 'Accept as feedback?')
const count = (n: number) => t(`보고 ${n}건`, n === 1 ? '1 report' : `${n} reports`)

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function AcceptCardSpot({ it }: { it: AcceptCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ask()} · {count(it.reports.length)}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 답한 뒤 접힌 한 줄. 받은 것은 피드백으로 가는 링크, 받지 못한 것은 까닭 */
function Answered({ it, dock }: { it: AcceptCardItem; dock?: boolean }) {
  const done = it.done ?? [], failed = it.failed ?? [], first = done[0]
  const what = (id: string) => it.reports.find((r) => r.id === id)?.what ?? id
  return (
    <AskFrame dock={dock} kind="permit" done ui="받기 카드" className="ac-fbcard" top={<>
      <CardLabel>{it.answer === 'accepted' ? t(`${done.length}건을 피드백으로 받음`, `${done.length} accepted as feedback`) : it.answer === 'withdrawn' ? t('새 카드로 바뀜', 'Replaced by a new card') : t('받지 않음', 'Not accepted')}</CardLabel>
      {first
        ? <a className="kcard-m" data-ui="받은 피드백 보기" href={first.key && done.length === 1 ? href({ page: 'feedback', key: first.key }) : href({ page: 'feedback' })} title={done.map((x) => what(x.id)).join('\n')}>{what(first.id)}{done.length > 1 && t(` 외 ${done.length - 1}건`, ` and ${done.length - 1} more`)}</a>
        : <span className="kcard-m">{count(it.reports.length)}</span>}
    </>}>
      {failed.length > 0 && <p className="error-text ac-info-warn" data-ui="받지 못한 보고">{t(`${failed.length}건은 받지 못했습니다`, `${failed.length} could not be accepted`)}: {failed.map((x) => `${what(x.id)} (${x.why})`).join(' · ')}</p>}
    </AskFrame>
  )
}

export function AcceptCard({ chat, it, dock, pager }: { chat: RowChat; it: AcceptCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const [out, setOut] = useState<ReadonlySet<string>>(new Set())
  if (it.answer) return <Answered it={it} dock={dock} />
  const ids = it.reports.filter((r) => !out.has(r.id)).map((r) => r.id)
  const toggle = (id: string) => setOut((v) => { const n = new Set(v); if (!n.delete(id)) n.add(id); return n })
  const tell = (picked: string[] | null) => {
    setBusy(true); setWarn('')
    void agentChatsApi.acceptCard(chat.id, picked ? { card: it.id, answer: 'accept', ids: picked } : { card: it.id, answer: 'drop' }).then((c) => {
      client.setQueryData(qk.agentChat(chat.id), c)
      if (picked) void client.invalidateQueries({ queryKey: qk.feedback })
    }).catch((e: unknown) => setWarn(errorOf(e))).finally(() => setBusy(false))
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="받기 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="offer" q={ask()} pager={pager} />}>
      <AskBox ui="받을 보고" label={t('받을 보고 · 뺀 것은 에이전트 제안에 그대로 남습니다', 'Reports to accept · the ones you leave out stay in Agent proposals')}>
        {it.reports.map((r) => {
          const on = !out.has(r.id)
          return (
            <div key={r.id} className="ac-acct pick" data-ui="받을 보고 줄" data-id={r.id}>
              <label className="ac-accept-row">
                <span className="ac-acct-mark"><input type="checkbox" className={`ac-pick${on ? ' on' : ''}`} checked={on} disabled={busy} onChange={() => toggle(r.id)} /></span>
                <span className="ac-acct-text"><span>{r.what}</span><span className="muted">{nameIn(KIND_NAME, r.kind)} · {t('중요도', 'Importance')} {nameIn(LEVEL_NAME, r.importance)}</span></span>
              </label>
              <Tag>{nameIn(TYPE_NAME, r.type)}</Tag>
              <a className="muted" data-ui="보고 열기" href={href({ page: 'feedback', proposals: true, report: r.id })} aria-label={t(`보고 열기: ${r.what}`, `Open the report: ${r.what}`)}>{t('열기', 'Open')}</a>
            </div>
          )
        })}
      </AskBox>
      {warn && <p className="error-text ac-info-warn" role="alert" data-ui="받기 카드 알림">{warn}</p>}
      <Choices busy={busy} choices={[
        { label: t(`${ids.length}건 받기`, `Accept ${ids.length}`), ui: '보고 받기 버튼', disabled: !ids.length, run: () => tell(ids) },
        { label: t('받지 않기', 'Do not accept'), ui: '보고 받지 않기 버튼', run: () => tell(null) },
      ]} />
    </AskFrame>
  )
}
