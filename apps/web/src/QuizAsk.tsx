/**
 * 문제 하나의 물음과 답 (명세 176 · 181): 대화의 문제 카드(AgentScreenQuiz.tsx)와 공부의 문제(StudySolve.tsx)가 함께 쓴다.
 * mine이 없으면 답하기 전이다: 정답을 그리지 않는다.
 */
import { t } from './i18n'
import { MemoText } from './memo'
import { ComposeBox } from './parts/Conversation'
import { cx } from './parts/cx'
import { Tag } from './parts/Tag'

export interface QuizAskProps {
  q: string; choices?: string[]; answer: string
  /** 내 답: 고르기면 번호, 아니면 적은 글 */
  mine?: string
  /** 답했지만 정답은 아직 보이지 않는다 (공부의 문제: 대화가 먼저 까닭을 되묻는 동안) */
  hidden?: boolean
  busy: boolean
  /** 적던 짧은 답 */
  own: string; setOwn(v: string): void
  onAnswer(mine: string): void
}

export function QuizAsk({ q, choices, answer, mine, hidden, busy, own, setOwn, onAnswer }: QuizAskProps) {
  const done = mine !== undefined, my = <Tag plain>{t('내 답', 'My answer')}</Tag>
  return <>
    <h4 className="scr-title"><MemoText text={q} /></h4>
    {choices ? <div className="ac-q"><div className="kcard-opts ac-choices" role="group" data-ui="문제 선택지 상자">
      {choices.map((x, i) => {
        const n = String(i + 1), on = mine === n
        const body = <><b className="mono">{n}</b><span className="ac-q-opt-text"><MemoText text={x} /></span></>
        return done
          ? <div key={n} className={cx('ac-choice ac-q-opt scr-told', on && 'on')} data-ui="문제 선택지">{body}{on && my}{!hidden && answer === n && <Tag strong>{t('정답', 'Right answer')}</Tag>}</div>
          : <button key={n} type="button" className="ac-choice ac-q-opt" data-ui="문제 선택지" disabled={busy} onClick={() => onAnswer(n)}>{body}</button>
      })}
    </div></div>
      : done ? <>
        <div className="scr-said">{my}<MemoText text={mine} /></div>
        <div className="scr-said"><Tag strong>{t('모범 답', 'Model answer')}</Tag><MemoText text={answer} /></div>
      </> : <ComposeBox ui="문제의 답" value={own} placeholder={t('답을 적어 주세요', 'Write your answer')} onChange={setOwn}
        send={{ onSend: () => { if (own.trim()) onAnswer(own.trim()) }, disabled: busy || !own.trim(), tip: t('답하기', 'Answer') }} />}
  </>
}
