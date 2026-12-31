import type { AskQuestion } from '@rw/core/contract/agentChats'
import { AskBox } from './AgentAskParts'
import { t } from './i18n'
import { CardPager } from './parts/Card'
import { ComposeBox } from './parts/Conversation'
import { Tag } from './parts/Tag'

/** 직접 쓴 답의 자리 (선택지 이름과 겹치지 않게) */
export const OWN = '\u0000own'

/** Native agent questions and a project interview share the same choice list and inline editor. */
export function QuestionChoices({ q, at, count, move, selected, pick, own, change, busy, limit }: {
  q: AskQuestion; at: number; count: number; move(i: number): void
  selected: string[]; pick(name: string): void; own: string; change(text: string): void; busy: boolean; limit?: number
}) {
  return <div className="ac-q" data-ui="질문">
    {(q.header || q.multi || count > 1) && <div className="ac-q-head">
      {q.header && <Tag>{q.header}</Tag>}
      {q.multi && <span className="muted ac-q-multi">{t('여럿 고르기', 'Pick any')}</span>}
      {count > 1 && <CardPager data-ui="질문 넘기기" at={at} count={count} onMove={move} prev={t('앞 질문', 'Previous question')} next={t('다음 질문', 'Next question')} />}
    </div>}
    <AskBox ui="질문 선택지 상자"><div className="kcard-opts ac-choices" role="group" aria-label={q.question}>
      {q.options.map((o, i) => {
        const on = selected.includes(o.label)
        return <button key={i} className={`ac-choice ac-q-opt${on ? ' on' : ''}`} data-ui="질문 선택지" aria-pressed={on} disabled={busy} onClick={() => pick(o.label)}>
          <b className="mono">{i + 1}</b><span className="ac-q-opt-text"><span>{o.label}</span>{o.description && <span className="muted">{o.description}</span>}</span>
        </button>
      })}
      <button className={`ac-choice ac-q-opt${selected.includes(OWN) ? ' on' : ''}`} data-ui="질문 직접 쓰기" aria-pressed={selected.includes(OWN)} disabled={busy} onClick={() => pick(OWN)}>
        <b className="mono">{q.options.length + 1}</b>{t('직접 쓰기', 'Write my own')}
      </button>
      {selected.includes(OWN) && <ComposeBox focus value={own} placeholder={t('답을 적어 주세요', 'Write your answer')}
        fieldUi={limit ? '답변 직접 입력' : undefined} maxLength={limit} onChange={change} />}
    </div></AskBox>
  </div>
}
