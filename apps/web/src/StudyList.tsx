import { useState } from 'react'
import { t } from './i18n'
import { TitleText } from './parts/cardParts'
import { Button } from './parts/Button'
import { Card } from './parts/Card'
import { cx } from './parts/cx'
import { Empty } from './parts/Empty'
import { FindBox } from './parts/FindBox'
import { HeadPick, PageHead } from './parts/PageHead'
import { PickChip } from './parts/PickChip'
import { Tag } from './parts/Tag'
import { usePhone } from './phoneLayout'
import { useScreenBar } from './phone/screen'
import { go } from './router'
import { store } from './store'
import { TopicActions, TopicTrash } from './StudyActions'
import { countOf, LinePreview, Mono, monoColors, Steps } from './StudyParts'
import { useStudyBooks } from './studyData'
import { dayName, nowIndex, pickTopics, stateOf, TOPIC_SORTS, TOPIC_STATES, topicsOf, type Topic, type TopicSort, type TopicState } from './studyModel'

const STATE_NAME: Record<TopicState, string> = { '공부 중': t('공부 중', 'Studying'), '시작 전': t('시작 전', 'Not started'), 멈춤: t('멈춤', 'Paused'), 끝냄: t('끝냄', 'Finished') }
const SORT_NAME: Record<TopicSort, string> = { last: t('최근 공부', 'Last studied'), name: t('이름', 'Name'), progress: t('진도', 'Progress') }
const SORT_KEY = 'rw-study-sort'
/** 이보다 장이 많으면 칸 대신 막대 하나 */
const STEPS = 12

/** 주제 목록 (명세 181, 12/30 사용자 결정 「표보다 긴 블럭」): 찾기 · 상태 알약 · 정렬, 주제마다 긴 블럭 하나 */
export function StudyList({ onAdd }: { onAdd(): void }) {
  const { books, enabled } = useStudyBooks(), phone = usePhone()
  const [q, setQ] = useState(''), [shelf, setShelf] = useState(false)
  const [state, setState] = useState<TopicState | null>(null)
  const [sort, setSortState] = useState<TopicSort>(() => TOPIC_SORTS.find((s) => s === store.get(SORT_KEY, 'last')) ?? 'last')
  const setSort = (s: TopicSort) => { setSortState(s); store.set(SORT_KEY, s) }
  useScreenBar(phone ? { title: t('주제 목록', 'Topics'), items: TOPIC_SORTS.map((s) => ({ label: `${t('정렬', 'Sort')}: ${SORT_NAME[s]}`, checked: sort === s, onClick: () => setSort(s) })) } : null)
  if (!enabled) return <Empty>{t('지식 라이브러리를 정하면 쓸 수 있습니다.', 'Available once a knowledge library is set.')}</Empty>
  const found = pickTopics(topicsOf(books ?? []), { q, state, sort }), colors = monoColors(books ?? [])
  const topics = found.filter((x) => !x.b.archived), archived = found.filter((x) => x.b.archived)
  return (
    <section className="pane st-list" data-ui="공부 주제 목록">
      <PageHead ui="공부 주제 목록 머리" title={<>{t('주제', 'Topics')} {books ? topics.length : '…'}</>}
        mid={<div className="st-picks" role="group" aria-label={t('상태', 'State')} data-ui="공부 주제 상태">{[null, ...TOPIC_STATES].map((s) => <PickChip key={s ?? 'all'} small on={state === s} onClick={() => setState(s)}>{s ? STATE_NAME[s] : t('모두', 'All')}</PickChip>)}</div>}
        find={<div className="pf"><FindBox value={q} placeholder={t('주제 이름 · 설명', 'Topic name or description')} aria-label={t('주제 찾기', 'Search topics')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur() }} /></div>}>
        {!phone && <HeadPick label={t('정렬', 'Sort')} ui="공부 주제 정렬" value={sort} onChange={(e) => { const s = TOPIC_SORTS.find((x) => x === e.target.value); if (s) setSort(s) }}>{TOPIC_SORTS.map((s) => <option key={s} value={s}>{SORT_NAME[s]}</option>)}</HeadPick>}
        <Button sm data-ui="공부 주제 더하기" onClick={onAdd}>+ {t('주제 추가', 'Add topic')}</Button>
      </PageHead>
      <div className="scroll st-blocks">
        {!books ? <Empty>{t('읽는 중…', 'Reading…')}</Empty>
          : topics.length ? topics.map((x) => <Block key={x.b.id} x={x} colors={colors} />)
            : <Empty>{!books.length ? t('아직 주제가 없습니다. 「주제 추가」로 더합니다.', 'No topics yet. Add one with "Add topic".') : archived.length ? t('보관한 주제만 있습니다.', 'Only archived topics.') : t('찾는 주제가 없습니다.', 'No topics match.')}</Empty>}
        {archived.length > 0 && <>
          <button type="button" className="ts-fold-h" aria-expanded={shelf} data-ui="공부 보관 칸" onClick={() => setShelf(!shelf)}><span className={cx('ts-chev', shelf && 'open')} aria-hidden>›</span>{t('보관', 'Archived')} {archived.length}</button>
          {shelf && archived.map((x) => <Block key={x.b.id} x={x} colors={colors} />)}</>}
        <TopicTrash />
      </div>
    </section>
  )
}

function Block({ x, colors }: { x: Topic; colors: ReturnType<typeof monoColors> }) {
  const { b, last } = x, state = stateOf(x), now = b.parts[nowIndex(b.parts)]
  return (
    <Card link className="st-block" data-ui="공부 주제 블럭" data-ui-item={b.title} onClick={() => go({ page: 'study', book: b.id })}>
      <Mono b={b} colors={colors} />
      <span className="st-b-name"><button type="button" className="st-name" title={b.title}>{b.title}</button>{b.summary && <small title={b.summary}><LinePreview text={b.summary} /></small>}</span>
      <span className="st-b-now">{now && <><span className="st-cap">{state === '시작 전' ? t('첫 장', 'First chapter') : t('지금', 'Now')}</span><span title={now.title}><TitleText text={now.title} /></span></>}</span>
      <span className="st-b-steps">{b.parts.length ? <><Steps parts={b.parts} max={STEPS} /><span>{countOf(b)}</span></> : t('장 없음', 'No chapters')}</span>
      <span className="st-b-last">{state === '멈춤' && <Tag>{STATE_NAME[state]}</Tag>}{state === '끝냄' ? `✓ ${STATE_NAME[state]}` : last ? dayName(last) : STATE_NAME[state]}</span>
      <TopicActions b={b} className="st-b-go" />
    </Card>
  )
}
