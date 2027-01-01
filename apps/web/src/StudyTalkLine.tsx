import type { StudyCard } from '@rw/core/contract/studyCard'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { go } from './router'
import { talkRoute } from './studyData'
import { noteRoute } from './studyNote'

const doneLabel = (it: StudyCard) => it.answer === 'created' ? t('공부 주제를 만듦', 'Made the study topic') : it.answer === 'changed' ? t('공부 주제에 적용함', 'Applied to the study topic')
  : it.answer === 'dropped' ? t('제안을 버림', 'Discarded the proposal') : t('닫힌 제안', 'Closed proposal')

/** 지식에 넣을 노트 (명세 175 PR 4): 그 노트의 화면으로 간다. 답은 거기 하단 띠에서 한다 (StudyKeep.tsx) */
function KeepLine({ it, id, of }: { it: StudyCard; id: string; of: string | undefined }) {
  if (!it.answer) return (
    <li className="ac-ask-spot" data-ui="지식에 넣을 노트 줄">
      <button className="ac-bar-line" title={it.why} onClick={() => go(noteRoute(id, it.book))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{of ? t('지식에 반영할 노트', 'Note to apply to Knowledge') : t('지식에 넣을 노트', 'Note for Knowledge')} · {it.title}</span>
        <span className="muted">{t('노트에서 확인하기 →', 'Read it in the note →')}</span>
      </button>
    </li>
  )
  const done = it.answer === 'moved' ? of ? t('지식에 반영함', 'Applied to Knowledge') : t('지식에 넣음', 'Put in Knowledge') : it.answer === 'dropped' ? t('지식에 넣지 않음', 'Not put in Knowledge') : t('닫힌 줄', 'Closed')
  return <li className="ac-note muted" data-ui="지식에 넣을 노트 줄" title={it.why}><span>{done} · {it.answer === 'withdrawn' ? it.title : <TextButton inherit onClick={() => go(it.answer === 'moved' ? noteRoute(of ?? id, undefined) : noteRoute(id, it.book))}>{it.title}</TextButton>}</span></li>
}

/** 대화 속의 공부 주제 제안 (명세 181 PR 2): 답은 목차가 보이는 공부 화면에서 한다. 여기는 그리로 가는 한 줄이다 */
export function StudyLine({ chat, it }: { chat: string; it: StudyCard }) {
  if (it.note) return <KeepLine it={it} id={it.note.id} of={it.note.of?.id} />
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
