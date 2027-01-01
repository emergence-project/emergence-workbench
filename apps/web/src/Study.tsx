import { useEffect, useState } from 'react'
import type { StudyPart } from '@rw/core/contract/study'
import type { StudyBookRow } from './api'
import { isoDay } from './format'
import { Icon } from './icons'
import { t } from './i18n'
import { TitleText } from './parts/cardParts'
import { Button, IconButton, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { Empty } from './parts/Empty'
import { SideRow } from './parts/SideRow'
import { Tag } from './parts/Tag'
import { usePhone } from './phoneLayout'
import { go, type StudyView } from './router'
import { SideTabs } from './SectionToc'
import { store } from './store'
import { TopicActions } from './StudyActions'
import { countOf, LinePreview, Mark, Mono, monoColors, Steps } from './StudyParts'
import { studyChanged, useStudyBooks, useStudyTalks } from './studyData'
import { NewTopicDialog } from './StudyDialogs'
import { StudyList } from './StudyList'
import { DraftPage } from './StudyTalk'
import { StudyTopic } from './StudyTopic'
import { dayName, daysAgo, dueName, lastDay, nowIndex, polishSay, STALE_DAYS, topicsOf, type Topic } from './studyModel'

/**
 * 공부 (11/10 사용자 결정 "공부는 지식 라이브러리에", 명세 181).
 * 주제 하나(시험 범위 · 강좌 · 책 · 개념)가 라이브러리 study/<id>.yaml 하나이고, 장마다 상태 · 학습 목표 · 읽을 것 · 노트 · 할 일을 둔다.
 * 정리는 공부 노트에서 다듬고 안정된 것만 개념노트로 옮긴다(명세 175). 11/4에는 처음부터 개념노트에 쌓았다.
 * 왼쪽: 「공부」와 「목록」 두 줄(StudySide). 본문: 공부 현황(Overview) · 주제 목록(StudyList.tsx) · 주제 하나(StudyTopic.tsx).
 */

/** 「목록」 아래에 펼치는 최근 주제 수 (12/30 사용자 결정) */
const RECENT = 5

/** 공부의 왼쪽 사이드바 (명세 181): 「목록」을 누르면 목록이 열리고 최근 주제가 펼쳐진다. 목록에서 다시 누르면 접힌다 */
export function StudySide({ book, list, draft }: { book?: string; list?: boolean; draft?: string }) {
  const all = topicsOf(useStudyBooks().books ?? []), topics = all.filter((x) => !x.b.archived)
  const [open, setOpenState] = useState(() => store.get('rw-study-recent', false))
  const setOpen = (v: boolean) => { setOpenState(v); store.set('rw-study-recent', v) }
  // 보관한 주제는 열어 둔 동안만 보인다
  const recent = all.filter((x) => x.b.id === book || (x.last && topics.indexOf(x) >= 0 && topics.indexOf(x) < RECENT))
  // 에이전트와 정하는 중인 새 주제. 만들기 전이라 수에는 세지 않는다
  const drafts = (useStudyTalks() ?? []).filter((x) => !x.book), shown = open || !!draft
  return (
    <div className="cn-side" data-ui="공부 목록">
      <SideTabs label={t('공부', 'Study')}>
      <div className="side-quick" data-ui="빠른 이동">
        <SideRow on={!book && !list && !draft} icon={Icon.study} label={t('공부', 'Study')} data-ui="공부 줄" onClick={() => go({ page: 'study' })} />
        <SideRow on={!!list || (!!book && !open)} icon={Icon.list} label={t('목록', 'List')} open={shown} data-ui="공부 목록 줄"
          onClick={() => { setOpen(list ? !open : true); if (!list) go({ page: 'study', list: true }) }}>{topics.length > 0 && <span className="n">{topics.length}</span>}</SideRow>
        {shown && recent.length + drafts.length > 0 && <div className="tree-notes side-sub">{recent.map(({ b }) => (
          <SideRow key={b.id} sub on={book === b.id} label={b.title} title={b.title} data-ui="공부 최근 주제 줄" data-ui-item={b.title} onClick={() => go({ page: 'study', book: b.id })}>{b.chapters > 0 && <span className="n">{b.done}/{b.chapters}</span>}</SideRow>))}
          {drafts.map((x) => <SideRow key={x.chat} sub on={draft === x.chat} label={x.title} title={x.title} data-ui="공부 정하는 주제 줄" data-ui-item={x.title} onClick={() => go({ page: 'study', draft: x.chat })}><Tag>{t('초안', 'Draft')}</Tag></SideRow>)}</div>}
      </div>
      </SideTabs>
    </div>
  )
}

export function StudyPage({ book, chapter, view, set, list, draft, rightOpen, onSaved }: { book?: string; draft?: string; chapter?: number; view?: StudyView; set?: string; list?: boolean; rightOpen: boolean; onSaved(msg: string): void }) {
  const [adding, setAdding] = useState(false)
  // 뒤로 가기로 다른 공부 화면에 가면 창을 닫는다
  useEffect(() => setAdding(false), [book, draft, list, view])
  return (
    <main className="kn-page st-page" data-ui="공부">
      {book ? <StudyTopic key={book} id={book} chapter={chapter} view={view} set={set} rightOpen={rightOpen} onSaved={onSaved} />
        : draft ? <DraftPage key={draft} chat={draft} rightOpen={rightOpen} onSaved={onSaved} />
        : list ? <StudyList onAdd={() => setAdding(true)} />
          : <div className="scroll st-main"><Overview onAdd={() => setAdding(true)} /></div>}
      {adding && <NewTopicDialog onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); studyChanged(); onSaved(t('주제를 추가했습니다', 'Added the topic')); go({ page: 'study', book: id }) }} />}
    </main>
  )
}

// ---------- 공부 현황 (12/29 사용자 결정: 최근 주제 셋은 큰 카드, 나머지는 「다른 주제」의 작은 카드, 아래에 모든 주제에 걸친 것) ----------

const openTopic = (b: StudyBookRow) => go({ page: 'study', book: b.id })
/** 큰 카드로 보이는 주제 수 */
const BIG = 3
/** 다른 주제의 작은 카드 수. 나머지는 목록에서 본다 (명세 181) */
const MINIS = 6
/** 큰 카드 · 작은 카드에서 장마다 한 칸으로 그리는 장 수 */
const STEPS = 24
const MINI_STEPS = 8

function Overview({ onAdd }: { onAdd(): void }) {
  const { books, enabled } = useStudyBooks(), phone = usePhone()
  if (!enabled) return <Empty>{t('지식 라이브러리를 정하면 쓸 수 있습니다.', 'Available once a knowledge library is set.')}</Empty>
  if (!books) return <div className="cn-loading">{t('읽는 중…', 'Reading…')}</div>
  // 보관한 주제는 현황에서 뺀다: 카드와 「모든 주제」의 셈 모두 (12/31)
  const topics = topicsOf(books.filter((b) => !b.archived)), colors = monoColors(books), rest = topics.slice(BIG)
  return (
    <section className="st-over" data-ui="공부 현황">
      <h2 className="st-h">{!phone && t('공부 현황', 'Study overview')}<span className="sp" />
        {/* 폰의 머리줄에는 새로 만들기 ＋가 이미 있어, 여기는 이름을 적는다 */}
        {phone ? <Button data-ui="공부 주제 더하기" onClick={onAdd}>＋ {t('주제', 'Topic')}</Button> : <IconButton data-ui="공부 주제 더하기" data-tip={t('주제 추가', 'Add a topic')} aria-label={t('주제 추가', 'Add a topic')} onClick={onAdd}>{Icon.plus}</IconButton>}</h2>
      {topics.length === 0 && books.length > 0 ? <Empty>{t('모든 주제를 보관했습니다.', 'Every topic is archived.')} <TextButton data-ui="공부 주제 목록 열기" onClick={() => go({ page: 'study', list: true })}>{t('목록 보기', 'Open the list')}</TextButton></Empty>
        : topics.length === 0 ? <Empty>{t('아직 공부할 것이 없습니다. 위의 ＋로 더합니다.', 'Nothing to study yet. Add something with ＋ above.')}</Empty> : <>
        <div className="st-cards">{topics.slice(0, BIG).map((x) => <TopicCard key={x.b.id} x={x} colors={colors} />)}</div>
        {rest.length > 0 && <>
          <h3 className="st-over-h">{t('다른 주제', 'Other topics')} <span>{rest.length}</span></h3>
          <div className="st-minis">{rest.slice(0, MINIS).map((x) => <TopicMini key={x.b.id} x={x} colors={colors} />)}</div></>}
        {(phone || rest.length > MINIS) && <TextButton sm muted className="st-minis-more" data-ui="공부 주제 목록 열기" onClick={() => go({ page: 'study', list: true })}>
          {rest.length > MINIS ? t(`${rest.length - MINIS}개 더 보기`, `${rest.length - MINIS} more`) : t('목록 보기', 'Open the list')}</TextButton>}
        <h3 className="st-over-h">{t('모든 주제', 'All topics')}</h3>
        <Across topics={topics} />
      </>}
    </section>
  )
}

/** 이름은 키보드로도 누르는 단추이고, 카드의 어디를 눌러도 같은 곳이 열린다 */
const TopicName = ({ b }: { b: StudyBookRow }) => <button type="button" className="st-name" title={b.title}>{b.title}</button>
type CardProps = { x: Topic; colors: ReturnType<typeof monoColors> }

function TopicCard({ x: { b, last }, colors }: CardProps) {
  const at = nowIndex(b.parts), now = b.parts[at], next = b.parts.filter((p) => p.state === '아직' && p !== now)
  // 공부한 장: 마지막으로 공부한 것부터. 날이 같거나 없으면 뒤의 장부터
  const done = b.parts.filter((p) => p.state === '끝').reverse().sort((p, q) => (lastDay(q) ?? '').localeCompare(lastDay(p) ?? ''))
  const rest = last && now ? daysAgo(last) : 0
  const none = (text: string) => <span className="st-none">{text}</span>
  return (
    <Card className="st-topic" link data-ui="공부 주제 카드" data-ui-item={b.title} onClick={() => openTopic(b)}>
      <div className="st-cell">
        <div className="st-topic-h"><Mono b={b} colors={colors} /><span className="st-two"><TopicName b={b} />
          <span className="st-sub">{rest >= STALE_DAYS ? <Tag>{t(`${Math.floor(rest / 7)}주째 멈춤`, `Paused ${Math.floor(rest / 7)} weeks`)}</Tag> : [last && dayName(last), b.due && dueName(b.due)].filter(Boolean).join(' · ')}</span></span><TopicActions b={b} /></div>
        <span className="st-steps-row"><Steps parts={b.parts} max={STEPS} /><span>{[countOf(b), polishSay(b.polishing)].filter(Boolean).join(' · ')}</span></span>
      </div>
      <div className="st-cell"><span className="st-cap">{t('지금', 'Now')}</span>{now ? <b className="st-now" title={now.title}><TitleText text={now.title} /></b> : none(b.parts.length ? t('모두 공부했습니다.', 'All studied.') : t('장이 없습니다.', 'No chapters.'))}</div>
      <div className="st-cell"><span className="st-cap">{t('다음에 공부할 것', 'Up next')}</span>
        {next.length === 0 ? none(t('없음', 'None')) : next.slice(0, 2).map((p, i) => <span key={i} className="st-item"><Mark state="아직" /><span className="st-title" title={p.title}><TitleText text={p.title} /></span></span>)}</div>
      <div className="st-cell"><span className="st-cap">{t('공부한 것', 'Studied')}</span>
        {done.length === 0 ? none(t('없음', 'None')) : done.slice(0, 2).map((p, i) => <span key={i} className="st-item done"><Mark state="끝" /><span className="st-title" title={p.title}><TitleText text={p.title} /></span>{lastDay(p) && <em>{dayName(lastDay(p)!)}</em>}</span>)}</div>
    </Card>
  )
}

function TopicMini({ x: { b, last }, colors }: CardProps) {
  return (
    <Card className="st-mini" link data-ui="공부 작은 주제 카드" data-ui-item={b.title} onClick={() => openTopic(b)}>
      <div className="st-topic-h"><Mono b={b} colors={colors} /><span className="st-two"><TopicName b={b} />
        <span className="st-sub">{b.parts.length > 0 && <Steps parts={b.parts} max={MINI_STEPS} />}{b.parts.length === 0 ? t('장이 없습니다.', 'No chapters.') : [countOf(b), last ? dayName(last) : b.parts.every((p) => p.state === '아직') ? t('시작 전', 'Not started') : '', polishSay(b.polishing)].filter(Boolean).join(' · ')}</span></span><TopicActions b={b} /></div>
    </Card>
  )
}

interface Left { b: StudyBookRow; /** 장 번호. 없으면 딸린 장이 없는 것 */ no?: number; text: string }
/** 모든 주제에 걸친 것: 최근 7일 · 남은 할 일 · 아직 쓰지 않은 노트 (끝낸 장의 것은 세지 않는다) */
function Across({ topics }: { topics: Topic[] }) {
  const live = topics.flatMap(({ b }) => b.parts.flatMap((p: StudyPart, i) => (p.state === '끝' ? [] : [{ b, p, no: i + 1 }])))
  const todo: Left[] = [...live.flatMap(({ b, p, no }) => p.todo.map((text) => ({ b, no, text }))), ...topics.flatMap(({ b }) => b.todo.map((text) => ({ b, text })))]
  const notes = [...new Map(live.flatMap(({ b, p, no }) => p.missing.map((n): [string, Left] => [n.id, { b, no, text: n.title }]))).values()]
  const studied = new Set(topics.flatMap(({ b }) => b.parts.flatMap((p) => p.days)))
  const now = new Date()
  const week = [6, 5, 4, 3, 2, 1, 0].map((n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n))
  return (
    <div className="st-across">
      <div data-ui="최근 7일"><span className="st-cap">{t('최근 7일', 'Last 7 days')}</span>
        <div className="st-week">{week.map((d) => { const day = isoDay(d), on = studied.has(day)
          return <span key={day} className={on ? 'on' : ''} role="img" aria-label={`${dayName(day)}: ${on ? t('공부함', 'studied') : t('공부하지 않음', 'not studied')}`}><i />{t('일월화수목금토', 'SMTWTFS')[d.getDay()]}</span> })}</div></div>
      <Rows ui="남은 할 일" name={t('남은 할 일', 'To-dos left')} rows={todo} />
      <Rows ui="쓸 노트" name={t('아직 쓰지 않은 노트', 'Notes to write')} rows={notes} />
    </div>
  )
}

const ACROSS = 3
function Rows({ ui, name, rows }: { ui: string; name: string; rows: Left[] }) {
  const [all, setAll] = useState(false)
  return (
    <div data-ui={ui}><span className="st-cap">{name} {rows.length}</span>
      {rows.length === 0 && <span className="st-none">{t('없음', 'None')}</span>}
      {(all ? rows : rows.slice(0, ACROSS)).map(({ b, no, text }, i) => (
        <button key={i} type="button" className="st-over-row" title={text} onClick={() => go({ page: 'study', book: b.id, ...(no ? { chapter: no } : { view: 'plan' }) })}><span className="st-title"><LinePreview text={text} /></span><em>{b.title}</em></button>))}
      {rows.length > ACROSS && <TextButton sm muted className="st-board-more" onClick={() => setAll(!all)}>{all ? t('접기', 'Show less') : t(`${rows.length - ACROSS}개 더 보기`, `${rows.length - ACROSS} more`)}</TextButton>}
    </div>
  )
}
