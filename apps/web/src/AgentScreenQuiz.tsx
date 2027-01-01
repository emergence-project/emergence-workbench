/**
 * 조립한 카드의 문제 하나 (명세 176 PR 2): 고르기나 짧은 답. 정답 · 해설 · 근거는 답한 뒤에만 그린다.
 * 답은 서버의 카드에 남아 다른 화면을 보고 와도 있다. 에이전트에게는 「대화에 첨부」를 눌러 보낼 때만 간다.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ScreenAnswerBody, ScreenCard, ScreenQuiz } from '@rw/core/contract/screenCard'
import { agentChatsApi } from './api/agentChats'
import type { Chat } from './api'
import { askScope } from './AgentAskFrame'
import { errorOf } from './AgentChatParts'
import { sendToChat } from './ChatChips'
import { t } from './i18n'
import { Icon } from './icons'
import { useKeptText } from './keptEdit'
import { MemoText } from './memo'
import { Button } from './parts/Button'
import { ComposeBox } from './parts/Conversation'
import { cx } from './parts/cx'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { RefChips } from './RefsField'

/** 입력란에 붙일 글: 문제와 내 답, 정답 */
export function quizText(q: ScreenQuiz): string {
  const name = (n: string) => (q.choices ? `${n}. ${q.choices[Number(n) - 1] ?? ''}` : n)
  return [`${t('문제', 'Question')}: ${q.q}`, ...(q.choices ?? []).map((x, i) => `${i + 1}. ${x}`), `${t('내 답', 'My answer')}: ${name(q.mine ?? '')}`, `${q.choices ? t('정답', 'Right answer') : t('모범 답', 'Model answer')}: ${name(q.answer)}`].join('\n')
}

export function ScreenQuizPart({ chat, card, at, quiz: given, from }: { chat: string; card: ScreenCard; at: number; quiz: ScreenQuiz; from?: string[] }) {
  const client = useQueryClient()
  // 크게 보기는 연 때의 장을 들고 있으므로 답은 늘 대화의 지금 줄에서 읽는다
  const { data } = useQuery<Chat>({ queryKey: qk.agentChat(chat), enabled: false })
  const line = data?.items.find((x) => x.kind === 'screen' && x.id === card.id)
  const q = (line?.kind === 'screen' && line.pages[at]?.quiz) || given
  const [busy, setBusy] = useState(false), [fail, setFail] = useState('')
  const [own, setOwn] = useKeptText(askScope(chat, card.id), `quiz-${at}`) // 대화 안의 카드와 「크게 보기」에 함께 보일 수 있다
  const done = q.mine !== undefined
  const save = async (b: { mine: string } | { ok: boolean }) => {
    if (busy) return
    setBusy(true); setFail('')
    try { client.setQueryData(qk.agentChat(chat), await agentChatsApi.screenCard(chat, { card: card.id, page: at, ...b } satisfies ScreenAnswerBody)); if ('mine' in b) setOwn('') /* 보낸 답을 초안으로 남기지 않는다: 남으면 앱이 스스로 새로 고치지 못한다 */ } catch (e) { setFail(errorOf(e)) } finally { setBusy(false) }
  }
  const mine = <Tag plain>{t('내 답', 'My answer')}</Tag>
  return <div className="scr-quiz" data-ui="문제">
    <h4 className="scr-title"><MemoText text={q.q} /></h4>
    {q.choices ? <div className="ac-q"><div className="kcard-opts ac-choices" role="group" data-ui="문제 선택지 상자">
      {q.choices.map((x, i) => {
        const n = String(i + 1), on = q.mine === n
        const body = <><b className="mono">{n}</b><span className="ac-q-opt-text"><MemoText text={x} /></span></>
        return done
          ? <div key={n} className={cx('ac-choice ac-q-opt scr-told', on && 'on')} data-ui="문제 선택지">{body}{on && mine}{q.answer === n && <Tag strong>{t('정답', 'Right answer')}</Tag>}</div>
          : <button key={n} type="button" className="ac-choice ac-q-opt" data-ui="문제 선택지" disabled={busy} onClick={() => void save({ mine: n })}>{body}</button>
      })}
    </div></div>
      : done ? <>
        <div className="scr-said">{mine}<MemoText text={q.mine ?? ''} /></div>
        <div className="scr-said"><Tag strong>{t('모범 답', 'Model answer')}</Tag><MemoText text={q.answer} /></div>
      </> : <ComposeBox ui="문제의 답" value={own} placeholder={t('답을 적어 주세요', 'Write your answer')} onChange={setOwn}
        send={{ onSend: () => { if (own.trim()) void save({ mine: own.trim() }) }, disabled: busy || !own.trim(), tip: t('답하기', 'Answer') }} />}
    {done && q.why && <MemoText text={q.why} />}
    {fail && <p className="error-text" role="alert" data-ui="문제 알림">{fail}</p>}
    {done && <div className="scr-quiz-foot">
      {from && <div className="scr-from-row"><span className="muted">{t('근거', 'Sources')}</span><RefChips list={from} rid={card.rid} /></div>}
      <span className="scr-quiz-acts">
        {!q.choices && <span className="scr-mark" role="group" aria-label={t('모범 답과 견주기', 'Compare with the model answer')}>
          <Button data-ui="문제 맞음" aria-pressed={q.ok === true} disabled={busy} onClick={() => void save({ ok: true })}>{q.ok === true && <span className="ico" aria-hidden>{Icon.check}</span>}{t('맞음', 'Right')}</Button>
          <Button data-ui="문제 틀림" aria-pressed={q.ok === false} disabled={busy} onClick={() => void save({ ok: false })}>{q.ok === false && <span className="ico" aria-hidden>{Icon.check}</span>}{t('틀림', 'Wrong')}</Button>
        </span>}
        <Button data-ui="문제를 대화에 첨부" data-tip={t('문제와 내 답을 입력란에 붙입니다. 보내지는 않습니다', 'Puts the question and your answer in the input box. Nothing is sent yet')}
          onClick={() => sendToChat(chat, { kind: 'selection', ref: `${t('문제', 'Question')} · ${card.title}`.slice(0, 400), label: `${card.title.slice(0, 40)} · ${t(`${at + 1}번`, `question ${at + 1}`)}`, text: quizText(q).slice(0, 4000) })}>{t('대화에 첨부', 'Attach to chat')}</Button>
      </span>
    </div>}
  </div>
}
