import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AskQuestion } from '@rw/core/contract/agentChats'
import type { Chat, ChatMessageBody } from './api'
import { t } from './i18n'
import { forgetKept, useKept } from './keptEdit'
import { ChoiceToggle, lastReply } from './NextActions'
import { Button, IconButton } from './parts/Button'
import { AskFrame } from './AgentAskFrame'
import { AskBox, AskHead } from './AgentAskParts'
import { Icon } from './icons'
import { QuestionChoices, OWN } from './QuestionChoices'
import { skipGate } from './questionSteps'

type Entry = { selected: string[]; own: string; skipped?: boolean }
const blank: Entry = { selected: [], own: '' }
const valueOf = (entry = blank) => [...entry.selected.filter(n => n !== OWN), entry.own.trim()].filter(Boolean).join(', ')

export function answerBatch(questions: AskQuestion[], entries: Entry[]) {
  return [t('질문에 대한 답변', 'Answers'), ...questions.map((q, i) =>
    (i + 1) + '. ' + q.question + '\n' + (valueOf(entries[i]) || t('건너뜀 · 미정', 'Skipped · undecided')))].join('\n\n')
}

type Props = { children: ReactNode; send(message: ChatMessageBody): Promise<boolean> }

export function ReplyQuestions({ chat, children, send }: Props & { chat: Chat }) {
  const reply = lastReply(chat)
  if (!reply?.questions?.length) return <>{children}</>
  const scope = 'questions:' + chat.id + ':' + reply.at
  return <Batch key={scope} scope={scope} questions={reply.questions} send={send}>{children}</Batch>
}

function Batch({ scope, questions, children, send }: Props & { scope: string; questions: AskQuestion[] }) {
  const [open, setOpen] = useState(true)
  const [at, go] = useKept(scope, 'at', 0)
  const [entries, setEntries] = useKept<Entry[]>(scope, 'answers', [])
  const [maySkip] = useState(skipGate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open && document.activeElement === document.body) heading.current?.focus({ preventScroll: true }) }, [open, at])
  const count = questions.length
  const current = questions[at]
  const entry = entries[at] ?? blank
  const update = (next: Entry) => setEntries(prev => { const copy = [...prev]; copy[at] = next; return copy })
  const move = (i: number) => { go(i); heading.current?.focus({ preventScroll: true }) }
  // A pager jump never silently skips an unanswered question.
  const next = questions.findIndex((_, i) => {
    const answer = entries[i]
    return i !== at && (!answer || (!answer.skipped && !valueOf(answer)) || (answer.selected.includes(OWN) && !answer.own.trim()))
  })
  const advance = () => move(next < 0 ? count : next)
  const direct = entry.selected.includes(OWN)
  const ready = !!valueOf(entry) && (!direct || !!entry.own.trim())

  const pick = (name: string) => {
    if (!current?.multi) {
      update({ selected: [name], own: name === OWN ? entry.own : '' })
      if (name !== OWN) advance()
      return
    }
    const selected = entry.selected.includes(name) ? entry.selected.filter(n => n !== name) : [...entry.selected, name]
    update({ selected, own: selected.includes(OWN) ? entry.own : '' })
  }
  const submit = async () => {
    if (busy) return
    setBusy(true); setError('')
    try {
      if (await send({ text: answerBatch(questions, entries) })) forgetKept(scope)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  if (!open) {
    const label = t('질문에 답하기', 'Answer questions')
    return <><div className="ac-next"><ChoiceToggle ui="질문 접기 펼치기" label={label} open={false} toggle={() => setOpen(true)} /></div>{children}</>
  }
  const fold = t('질문 접기', 'Collapse questions')
  return <div className="ac-ask-dock" data-ui="대화 질문" onKeyDown={e => {
    if (busy || e.nativeEvent.isComposing || e.repeat) return
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); return }
    if (!current) return
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && ready) { e.preventDefault(); advance(); return }
    if (e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return
    const n = Number(e.key)
    if (Number.isInteger(n) && n > 0 && n <= current.options.length + 1) {
      e.preventDefault(); pick(current.options[n - 1]?.label ?? OWN)
    }
  }}>
    <AskFrame dock kind="permit" done={false} ui="질문 카드" className="ac-ask ac-question ac-interview"
      top={<AskHead kind="question" q={current?.question ?? t('답변 확인', 'Review answers')} pager={
        <IconButton sm aria-label={fold} data-tip={fold} data-ui="질문 접기 펼치기" disabled={busy} onClick={() => setOpen(false)}>{Icon.caret}</IconButton>
      } />}>
      <div ref={heading} className="ac-q-keys" tabIndex={-1} aria-label={current?.question ?? t('답변 확인', 'Review answers')}>
        {current ? <QuestionChoices key={at} q={current} at={at} count={count} move={move} busy={busy}
          selected={entry.selected} pick={pick} own={entry.own} change={own => update({ ...entry, own })} limit={1000} />
          : <div className="ac-q" data-ui="답변 확인"><AskBox><div className="kcard-opts ac-choices">
            {questions.map((q, i) => <button className="ac-choice ac-q-opt" key={i} disabled={busy} onClick={() => move(i)}>
              <b className="mono">{i + 1}</b>
              <span className="ac-q-opt-text"><span className="muted">{q.question}</span>
                <span>{valueOf(entries[i]) || t('건너뜀 · 미정', 'Skipped · undecided')}</span></span>
              <span className="muted">{t('수정', 'Edit')}</span>
            </button>)}
          </div></AskBox></div>}
        {error && <div role="alert" className="error-text">{error}</div>}
        <div className="ac-card-row ac-answers">
          <span className="sp" />
          {current ? <>
            <Button data-ui="질문 건너뛰기" onClick={() => { if (maySkip(performance.now())) { update({ ...blank, skipped: true }); advance() } }}>{t('건너뛰기', 'Skip')}</Button>
            <Button primary disabled={!ready} data-ui="답변 다음" onClick={advance}>
              {next < 0 ? t('답변 확인', 'Review answers') : t('다음', 'Next')}
            </Button>
          </> : <Button primary disabled={busy} data-ui="답변 한 번에 보내기" onClick={() => void submit()}>{t('답변 보내기', 'Send answers')}</Button>}
        </div>
      </div>
    </AskFrame>
  </div>
}
