import type { StudyCard } from '@rw/core/contract/studyCard'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { go } from './router'
import { talkRoute } from './studyData'

const doneLabel = (it: StudyCard) => it.answer === 'created' ? t('공부 주제를 만듦', 'Made the study topic') : it.answer === 'changed' ? t('공부 주제에 적용함', 'Applied to the study topic')
  : it.answer === 'dropped' ? t('제안을 버림', 'Discarded the proposal') : t('닫힌 제안', 'Closed proposal')

/** 대화 속의 공부 주제 제안 (명세 181 PR 2): 답은 목차가 보이는 공부 화면에서 한다. 여기는 그리로 가는 한 줄이다 */
export function StudyLine({ chat, it }: { chat: string; it: StudyCard }) {
  if (!it.answer) return (
    <li className="ac-ask-spot" data-ui="공부 제안 줄">
      <button className="ac-bar-line" title={it.why} onClick={() => go(talkRoute({ chat, ...(it.book && { book: it.book }) }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{it.book ? t('목차 제안', 'Outline proposal') : t('주제 초안', 'Topic draft')} · {it.title}</span>
        <span className="muted">{t('공부 화면에서 답하기 →', 'Answer on the study page →')}</span>
      </button>
    </li>
  )
  const book = it.made ?? it.book
  return <li className="ac-note muted" data-ui="공부 제안 줄" title={it.why}><span>{doneLabel(it)} · {book && it.answer !== 'withdrawn' ? <TextButton inherit onClick={() => go({ page: 'study', book })}>{it.title}</TextButton> : it.title}</span></li>
}
