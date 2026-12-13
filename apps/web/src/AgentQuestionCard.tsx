// 질문 카드 (12/13 사용자 「(가) 방법」, 피드백 12/10 09:52 「AskUserQuestion이 도구 코드 그대로 보임」): 에이전트가 AskUserQuestion으로 물으면
// 허락 카드의 코드 상자 대신 질문 · 선택지 단추를 보인다. 고른 답은 도구의 답으로 에이전트에게 간다 (서버 agentQuestions.ts). 사용자만 답한다
import { useState } from 'react'
import type { Chat } from './api'
import { useAnswer, AskFrame, type Ask } from './AgentChatItems'
import { CardActions, CardLabel, CardTurn } from './parts/Card'
import { Tag } from './parts/Tag'
import { Button } from './parts/Button'
import { Segmented } from './parts/Segmented'
import { ListArea } from './ListArea'
import { t } from './i18n'

/** 직접 쓴 답의 자리 (선택지 이름과 겹치지 않게) */
const OWN = '\u0000own'

export function QuestionCard({ chat, it, onError, dock, pager }: { chat: Chat; it: Ask; onError(m: string): void; dock?: boolean; pager?: React.ReactNode }) {
  const { busy, answer } = useAnswer(chat, it.id, onError)
  const qs = it.questions ?? []
  const done = !!it.answer
  // 질문마다 고른 선택지 이름들과 직접 쓴 글
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [own, setOwn] = useState<Record<string, string>>({})
  const valueOf = (q: string): string => {
    const names = (picked[q] ?? []).filter((n) => n !== OWN)
    const mine = (picked[q] ?? []).includes(OWN) ? (own[q] ?? '').trim() : ''
    return [...names, ...(mine ? [mine] : [])].join(', ')
  }
  const ready = qs.length > 0 && qs.every((q) => valueOf(q.question))
  const send = () => { if (ready) void answer('allow', { answers: Object.fromEntries(qs.map((q) => [q.question, valueOf(q.question)])) }) }
  const toggle = (q: string, name: string, multi?: boolean) => setPicked((p) => {
    const cur = p[q] ?? []
    return { ...p, [q]: multi ? (cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]) : [name] }
  })
  // 질문 하나 · 하나 고르기면 누르는 즉시 보낸다
  const quick = qs.length === 1 && !qs[0]!.multi
  // 질문이 여럿이면 한 장씩 넘긴다 (12/13 사용자 「질문은 넘기는 카드 방식이 아니야?」): 위 단계 줄로 오가고, 하나 고르기는 고르면 다음 장으로
  const [at, setAt] = useState(0)
  const paged = qs.length > 1
  const last = at >= qs.length - 1
  const shown = paged ? qs.slice(at, at + 1) : qs
  const pick = (q: (typeof qs)[number], name: string) => {
    if (quick && name !== OWN) return void answer('allow', { answers: { [q.question]: name } })
    toggle(q.question, name, q.multi)
    if (paged && !q.multi && name !== OWN && !last) setAt(at + 1)
  }
  return (
    <AskFrame dock={dock} kind="permit" done={done} ui="질문 카드" className="ac-ask ac-question"
      top={<>
        {!done && <CardTurn />}
        <CardLabel>{done ? (it.expired ? t('답하기 전에 멈춤', 'Stopped before an answer') : it.answer === 'deny' ? t('답하지 않고 닫음', 'Closed without answering') : t('답함', 'Answered')) : t('질문', 'Question')}</CardLabel>
        {done && <span className="kcard-m ac-ask-sum one" title={qs.map((q) => q.question).join('\n')}>{qs[0]?.question}</span>}
        {pager && <CardActions>{pager}</CardActions>}
      </>}>
      {done
        ? it.picked && <ul className="ac-q-picked" data-ui="고른 답">{qs.map((q) => <li key={q.question}><span className="muted">{q.header ?? q.question}</span> {it.picked?.[q.question]}</li>)}</ul>
        : <>{paged && (
          <Segmented small className="ac-q-steps" data-ui="질문 단계" role="tablist">
            {qs.map((q, i) => (
              <button key={q.question} role="tab" aria-selected={i === at} className={i === at ? 'on' : undefined} disabled={busy} onClick={() => setAt(i)}>
                {valueOf(q.question) ? '✓ ' : ''}{q.header ?? `${i + 1}`}
              </button>
            ))}
          </Segmented>
        )}{shown.map((q) => (
          <div key={q.question} className="ac-q" data-ui="질문">
            <div className="ac-q-head">{q.header && !paged && <Tag>{q.header}</Tag>}<span className="ac-q-text">{q.question}</span>{q.multi && <span className="muted ac-q-multi">{t('여럿 고르기', 'Pick any')}</span>}</div>
            <div className="kcard-opts ac-choices" role="group">
              {q.options.map((o, i) => {
                const on = (picked[q.question] ?? []).includes(o.label)
                return (
                  <button key={o.label} className={`ac-choice ac-q-opt${on ? ' on' : ''}`} data-ui="질문 선택지" aria-pressed={on} disabled={busy}
                    onClick={() => pick(q, o.label)}>
                    <b className="mono">{i + 1}</b><span className="ac-q-opt-text"><span>{o.label}</span>{o.description && <span className="muted">{o.description}</span>}</span>
                  </button>
                )
              })}
              <button className={`ac-choice ac-q-opt${(picked[q.question] ?? []).includes(OWN) ? ' on' : ''}`} data-ui="질문 직접 쓰기" disabled={busy} onClick={() => pick(q, OWN)}>
                <b className="mono">{q.options.length + 1}</b>{t('직접 쓰기', 'Write my own')}
              </button>
              {(picked[q.question] ?? []).includes(OWN) && (
                <ListArea rows={2} autoFocus value={own[q.question] ?? ''} placeholder={t('답을 적어 주세요', 'Write your answer')} aria-label={t('직접 쓴 답', 'Your answer')} onText={(v) => setOwn((p) => ({ ...p, [q.question]: v }))} />
              )}
            </div>
          </div>
        ))}</>}
      {it.note && <div className="muted ac-hint">{t('한 말', 'Said')}: {it.note}</div>}
      {!done && (
        <div className="ac-card-row">
          <Button sm data-ui="질문 닫기" disabled={busy} onClick={() => void answer('deny')}>{t('답하지 않고 닫기', 'Close without answering')}</Button>
          <span className="sp" />
          {paged && at > 0 && <Button sm data-ui="질문 이전" disabled={busy} onClick={() => setAt(at - 1)}>{t('이전', 'Back')}</Button>}
          {paged && !last && <Button sm data-ui="질문 다음" disabled={busy || !valueOf(qs[at]!.question)} onClick={() => setAt(at + 1)}>{t('다음', 'Next')}</Button>}
          {(!paged || last) && (!quick || (picked[qs[0]?.question ?? ''] ?? []).includes(OWN)) && <Button sm data-ui="질문 답 보내기" disabled={busy || !ready} onClick={send}>{t('보내기', 'Send')}</Button>}
        </div>
      )}
    </AskFrame>
  )
}
