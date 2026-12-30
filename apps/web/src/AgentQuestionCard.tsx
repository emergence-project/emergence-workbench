// 질문 카드 (12/13 사용자 「(가) 방법」, 피드백 12/10 09:52 「AskUserQuestion이 도구 코드 그대로 보임」): 에이전트가 AskUserQuestion으로 물으면
// 허락 카드의 코드 상자 대신 질문 · 선택지 단추를 보인다. 고른 답은 도구의 답으로 에이전트에게 간다 (서버 agentQuestions.ts). 사용자만 답한다
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Chat } from './api'
import { useCmdEnter } from './cmdEnter'
import { askScope, useAnswer, AskFrame, type Ask } from './AgentAskFrame'
import { CardLabel, CardPager } from './parts/Card'
import { AskBox, AskHead } from './AgentAskParts'
import { Tag } from './parts/Tag'
import { Button, IconButton } from './parts/Button'
import { Icon } from './icons'
import { afterQuestion, skipGate } from './questionSteps'
import { ComposeBox } from './parts/Conversation'
import { forgetKept, useKept } from './keptEdit'
import { t } from './i18n'
import type { RowChat } from './rowChat'

/** 직접 쓴 답의 자리 (선택지 이름과 겹치지 않게) */
const OWN = '\u0000own'

export function QuestionCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: Ask; onError(m: string): void; dock?: boolean; pager?: React.ReactNode }) {
  const { busy, answer } = useAnswer(chat, it.id, onError)
  const qs = it.questions ?? []
  const done = !!it.answer
  // 질문마다 고른 선택지 이름들과 직접 쓴 글. 다른 화면을 보고 와도 남는다 (12/22)
  const scope = askScope(chat.id, it.id)
  useEffect(() => { if (done || it.expired) forgetKept(scope) }, [done, it.expired, scope])
  const [picked, setPicked] = useKept<Record<string, string[]>>(scope, 'picked', {})
  const [own, setOwn] = useKept<Record<string, string>>(scope, 'own', {})
  const valueOf = (q: string): string => {
    const names = (picked[q] ?? []).filter((n) => n !== OWN)
    const mine = (picked[q] ?? []).includes(OWN) ? (own[q] ?? '').trim() : ''
    return [...names, ...(mine ? [mine] : [])].join(', ')
  }
  // 건너뛴 질문의 글. 그 질문으로 돌아와 다시 고르면 풀린다
  const [skipped, setSkipped] = useKept<string[]>(scope, 'skipped', [])
  const toggle = (q: string, name: string, multi?: boolean) => {
    setSkipped((s) => s.filter((x) => x !== q))
    setPicked((p) => {
      const cur = p[q] ?? []
      return { ...p, [q]: multi ? (cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]) : [name] }
    })
  }
  // 질문 하나 · 하나 고르기면 누르는 즉시 보낸다
  const quick = qs.length === 1 && !qs[0]!.multi
  // 질문이 여럿이면 한 장씩 넘긴다 (12/13 사용자 「질문은 넘기는 카드 방식이 아니야?」): 답할 카드 묶음과 같은 넘기기(CardPager)를 질문 머리줄에 두고, 하나 고르기는 고르면 다음 장으로
  const [at, setAt] = useKept(scope, 'at', 0)
  const paged = qs.length > 1
  const last = at >= qs.length - 1
  const shown = paged ? qs.slice(at, at + 1) : qs
  const pick = (q: (typeof qs)[number], name: string) => {
    if (quick && name !== OWN) return void answer('allow', { answers: { [q.question]: name } })
    toggle(q.question, name, q.multi)
    if (paged && !q.multi && name !== OWN && !last) setAt(at + 1)
  }
  // 보내기 · 건너뛰기는 지금 질문을 마친다: 남은 질문이 있으면 그리로 넘기고, 없으면 답한 것을 보낸다 (피드백 12/23 17:00)
  const here = shown[0]?.question ?? ''
  const finish = (skips: string[]) => {
    const step = afterQuestion(qs.map((q) => q.question), paged ? at : 0, valueOf, skips)
    if ('go' in step) setAt(step.go)
    else if ('send' in step) void answer('allow', { answers: step.send })
    else void answer('deny')
  }
  const send = () => { if (valueOf(here)) finish(skipped) }
  const [maySkip] = useState(skipGate)
  const skip = () => {
    if (!maySkip(performance.now())) return
    const skips = [...skipped.filter((q) => q !== here), here]
    setSkipped(skips)
    setPicked((p) => ({ ...p, [here]: [] }))
    finish(skips)
  }
  // 키보드: 번호 키는 그 번호의 선택지, ⌘↵는 보내기 (허락 카드의 Choices와 같게). 입력 중이 아니면 카드에 초점을 두어 바로 받는다
  const keys = useRef<HTMLDivElement>(null)
  useEffect(() => { const a = document.activeElement; if (!done && (!a || a === document.body)) keys.current?.focus({ preventScroll: true }) }, [done, at])
  const sendKey = useCmdEnter(() => { if (!busy) send() })
  const onKey = (e: KeyboardEvent) => {
    const q = shown[0]
    if (sendKey.onKeyDown(e) || !q || busy || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || e.target instanceof HTMLTextAreaElement) return
    const n = Number(e.key)
    if (n < 1 || n > q.options.length + 1 || !Number.isInteger(n)) return
    e.preventDefault()
    pick(q, q.options[n - 1]?.label ?? OWN)
  }
  const close = <IconButton sm data-ui="질문 닫기" data-tip={t('답하지 않고 닫기', 'Close without answering')} aria-label={t('답하지 않고 닫기', 'Close without answering')} disabled={busy} onClick={() => void answer('deny')}>{Icon.x}</IconButton>
  return (
    <AskFrame dock={dock} kind="permit" done={done} ui="질문 카드" className="ac-ask ac-question"
      top={done ? <>
        <CardLabel>{it.expired ? t('답하기 전에 멈춤', 'Stopped before an answer') : it.answer === 'deny' ? t('답하지 않고 닫음', 'Closed without answering') : t('답함', 'Answered')}</CardLabel>
        <span className="kcard-m ac-ask-sum one" title={qs.map((q) => q.question).join('\n')}>{qs[0]?.question}</span>
      </> : <AskHead kind="question" q={shown[0]?.question ?? t('질문', 'Question')} pager={<>{pager}{close}</>} />}>
      {done
        ? it.picked && <ul className="ac-q-picked" data-ui="고른 답">{qs.map((q) => <li key={q.question}><span className="muted">{q.header ?? q.question}</span> {it.picked?.[q.question] ?? <span className="muted">{t('건너뜀', 'Skipped')}</span>}</li>)}</ul>
        : <div ref={keys} className="ac-q-keys" tabIndex={-1} onKeyDown={onKey} onCompositionEnd={sendKey.onCompositionEnd}>{shown.map((q) => (
          <div key={q.question} className="ac-q" data-ui="질문">
            {/* 묻는 말은 머리줄에. 여기는 그 질문의 머리표 · 여럿 고르기 · 넘기기만 */}
            {(q.header || q.multi || paged) && <div className="ac-q-head">{q.header && <Tag>{q.header}</Tag>}{q.multi && <span className="muted ac-q-multi">{t('여럿 고르기', 'Pick any')}</span>}
              {paged && <CardPager data-ui="질문 넘기기" at={at} count={qs.length} onMove={setAt} prev={t('앞 질문', 'Previous question')} next={t('다음 질문', 'Next question')} />}</div>}
            <AskBox ui="질문 선택지 상자"><div className="kcard-opts ac-choices" role="group">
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
                <ComposeBox focus value={own[q.question] ?? ''} placeholder={t('답을 적어 주세요', 'Write your answer')} onChange={(v) => setOwn((p) => ({ ...p, [q.question]: v }))} />
              )}
            </div></AskBox>
          </div>
        ))}
        <div className="ac-card-row ac-answers">
          <span className="sp" />
          <Button data-ui="질문 건너뛰기" disabled={busy} onClick={skip}>{t('건너뛰기', 'Skip')}</Button>
          {(!quick || (picked[here] ?? []).includes(OWN)) && <Button primary data-ui="질문 답 보내기" data-tip="⌘↵" disabled={busy || !valueOf(here)} onClick={send}>{t('보내기', 'Send')}</Button>}
        </div></div>}
      {it.note && <div className="muted ac-hint">{t('한 말', 'Said')}: {it.note}</div>}
    </AskFrame>
  )
}
