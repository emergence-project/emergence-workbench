import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID, studyBrief, studyPlaceOf } from '@rw/core'
import type { SaveStudyBookBody, StudyCheckBody } from '@rw/core/contract/study'
import type { StudyProblem, StudyProblems } from '@rw/core/contract/studyProblems'
import { AgentPanel } from './AgentChats'
import { useProjects } from './AgentChatParts'
import { InfoOrAgent } from './AgentSide'
import { studyApi, type StudyBook, type StudyState } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { MemoLine } from './memo'
import { TitleText } from './parts/cardParts'
import { Banner } from './parts/Banner'
import { Button, IconButton, TextButton } from './parts/Button'
import { cx } from './parts/cx'
import { LinkChip } from './parts/LinkChip'
import { MoreMenu } from './parts/MoreMenu'
import { Tag } from './parts/Tag'
import { usePhone } from './phoneLayout'
import { useScreenBar } from './phone/screen'
import { qk } from './queries'
import { go, type StudyView } from './router'
import { ScreenInfo } from './ScreenInfo'
import { openRight, useOwnTocSlot, useRightMode } from './noteScreen'
import { store } from './store'
import { AddLine, Bar, Mark, percent } from './StudyParts'
import { startTalk, studyChanged, takeBrought, useStudyChanged, useStudyTalks } from './studyData'
import { topicItems } from './StudyActions'
import { OutlineDialog, TopicDialog } from './StudyDialogs'
import { AdjustView, TalkPanel } from './StudyTalk'
import { AboutView, askAgent, ChapterView, ItemRow, PlanView, RefsView, type TopicActs } from './StudyViews'
import { ProblemDialog, ProblemsView, problemMenu, type ProblemActs } from './StudyProblems'
import { isPaused, reviewRun, solveRun, SolveView, withAdded, type Run } from './StudySolve'
import { SolveDock, SolvePanel, useSolveTalk } from './StudySolveTalk'
import { chapterBody, chapterName, dayName, dueLeft, dueName, groupsOf, itemsOf, lastOf, laterOf, nowIndex, polishSay, whyOf, type ChapterBody, type Group } from './studyModel'
import { noteRoute } from './studyNote'

const FOLD_KEY = 'rw-study-top-folded'
const VIEW_NAME: Record<StudyView, string> = { about: t('주제 설명', 'About this topic'), refs: t('참고 자료', 'References'), plan: t('읽을 것과 할 일', 'Reading and to-dos'), quiz: t('문제와 복습', 'Problems and review'), solve: t('문제 풀기', 'Solve problems'), outline: t('목차 조율', 'Adjust the outline') }
const REVIEW = t('복습', 'Review')
/** 이 주제를 지운 뒤 가는 곳 */
const leave = () => go({ page: 'study', list: true })
/** 서버가 한 번에 받는 파일의 크기 (routes/study.ts) */
const UPLOAD_MAX = 200 * 1024 * 1024
/** 위의 칸에 보이는 남은 것의 수 */
const TOP = 2

/**
 * 주제 하나 (명세 181). 위는 제목 · 진도와 「다음에 할 것 · 읽을 것 · 할 일 · 복습」, 아래는 고른 것의 내용이다.
 * 주제 설명 · 참고 자료 · 문제와 복습 · 목차는 왼쪽 사이드바의 「목차」 보기에 그린다 (2027-01-01 사용자 결정, 그 전에는 내용의 왼쪽 칸).
 * 자리는 고정이고 위젯이 없다 (12/30 사용자 결정). 폰은 위와 목차를 먼저 보이고, 고르면 내용만 보인다
 */
export function StudyTopic({ id, chapter, view, set, rightOpen, onSaved }: { id: string; chapter?: number; view?: StudyView; /** 푸는 묶음 */ set?: string; rightOpen: boolean; onSaved(msg: string): void }) {
  const phone = usePhone()
  const [book, setBook] = useState<StudyBook | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'edit' | 'outline' | null>(null)
  const [busy, setBusy] = useState(false)
  const [folded, setFoldedState] = useState(() => store.get(FOLD_KEY, false))
  const setFolded = (v: boolean) => { setFoldedState(v); store.set(FOLD_KEY, v) }
  /** 「이어서 하기」를 누른 횟수: 오른쪽이 그 장에서 아직 하지 않은 첫 항목까지 내린다 */
  const [goOn, setGoOn] = useState(0)
  const [quiz, setQuiz] = useState<StudyProblems | null>(null), [quizError, setQuizError] = useState<string | null>(null)
  const [solving, setSolving] = useState<Run | null>(null)
  const [asking, setAsking] = useState<{ problem?: StudyProblem; chapter?: number } | null>(null)
  const load = useCallback(() => {
    studyApi.get(id).then((b) => { setBook(b); setError(null) }).catch((e: Error) => setError(e.message))
    studyApi.problems(id).then((d) => { setQuiz(d); setQuizError(null) }).catch((e: Error) => { setQuiz(null); setQuizError(e.message) })
  }, [id])
  useEffect(load, [load])
  useStudyChanged(load)
  // 문제 화면 (명세 181 PR 4): 문제가 가운데 전체를 쓰고 대화가 옆에서 돕는다
  const solve = view === 'solve' && !!solving && !!quiz
  const putRun = useCallback((run: string, f: (r: Run) => Run) => setSolving((r) => (r?.id === run ? f(r) : r)), [])
  const solveTalk = useSolveTalk({ book, data: quiz, run: solve ? solving : null, put: putRun, onSaved })
  // 왼쪽 사이드바의 「목차」 보기. 목차를 조율하거나 문제를 푸는 동안은 목차를 치운다
  const tocSlot = useOwnTocSlot(phone || view === 'outline' || solve || (error && !book) ? null : id)
  const mode = useRightMode(), beside = phone || (mode === 'agent' && rightOpen)
  const begin = useCallback((run: Run) => { setSolving(run); if (!phone) openRight('agent') }, [phone])
  useEffect(() => {
    if (view !== 'solve' || !set || !quiz || solving?.set === set) return
    const list = quiz.problems.filter((p) => p.set === set), chat = takeBrought(id, set)
    if (list.length) begin({ ...solveRun(quiz, quiz.sets.find((s) => s.id === set)?.title ?? '', list, set), ...(chat && { chat }) })
  }, [view, set, quiz, solving?.set, begin, id])
  useEffect(() => { if (quiz) setSolving((r) => r && withAdded(r, quiz)) }, [quiz])

  const client = useQueryClient()
  const talk = useStudyTalks()?.find((x) => x.book === id)
  const at = book ? nowIndex(book.chapters) : -1
  // 오른쪽에 연 것: 주소가 정하고, 없으면 지금 공부하는 장 (모두 마쳤으면 첫 장)
  const sel: Exclude<StudyView, 'outline'> | number | null = view === 'outline' ? null : view === 'solve' && !solve ? 'quiz' : view ?? (chapter && book?.chapters[chapter - 1] ? chapter - 1 : book?.chapters.length && !phone ? Math.max(0, at) : null)
  const detail = phone && sel !== null
  const pane = useRef<HTMLDivElement>(null)
  useEffect(() => { pane.current?.scrollTo?.({ top: 0 }) }, [sel])
  const openChapter = (i: number) => go({ page: 'study', book: id, chapter: i + 1 })
  const openView = (v: StudyView) => go({ page: 'study', book: id, view: v })
  const title = !book ? '' : !detail ? book.title : typeof sel === 'number' ? book.chapters[sel]!.title : VIEW_NAME[sel]
  useScreenBar(phone && book ? { title, talk: { rid: LIBRARY_RID, name: t('이 주제', 'This topic'), doc: { kind: 'file', file: `study/${id}.yaml`, title: book.title } }, items: detail ? [] : [{ label: t('이름 · 날짜 수정', 'Edit name and date'), ui: '공부 주제 고치기', onClick: () => setDialog('edit') }, ...topicItems(book, leave)] } : null)

  if (error && !book) return <div className="st-main"><Banner danger>{t(`읽지 못했습니다: ${error}`, `Could not read: ${error}`)}</Banner></div>
  if (!book) return <div className="st-main"><div className="cn-loading">{t('읽는 중…', 'Reading…')}</div></div>

  /** 고친 결과를 화면과 목록에 보인다. 그새 파일이 바뀌었으면 알리고 다시 읽는다 */
  const run = async (f: () => Promise<StudyBook>): Promise<boolean> => {
    setBusy(true)
    try { setBook(await f()); studyChanged(); return true } catch (e) { onSaved(e instanceof Error ? e.message : String(e)); load(); return false } finally { setBusy(false) }
  }
  const save = (patch: Omit<SaveStudyBookBody, 'baseHash'>) => run(() => studyApi.save(id, { ...patch, baseHash: book.hash }))
  const acts: TopicActs = {
    busy, onSaved, save,
    check: (body: StudyCheckBody) => run(() => studyApi.check(id, body)),
    state: (i: number, state: StudyState) => run(() => studyApi.state(id, { chapter: i, title: book.chapters[i]!.title, state })),
    chapter: (i: number, patch: (c: ChapterBody) => Partial<ChapterBody>) => save({ chapters: book.chapters.map((c, j) => { const b = chapterBody(c, j); return i === j ? { ...b, ...patch(b) } : b }) }),
    upload: (i, files) => {
      const big = files.find((f) => f.size > UPLOAD_MAX)
      if (big) { onSaved(t(`「${big.name}」은 200MB가 넘어 올리지 못합니다`, `"${big.name}" is over 200 MB and cannot be uploaded`)); return Promise.resolve(false) }
      return run(async () => { let b = book; for (const f of files) b = await studyApi.upload(id, i, book.chapters[i]!.title, f); return b })
        .finally(() => void client.invalidateQueries({ queryKey: qk.outputs(studyPlaceOf(id)) }))
    },
    open: openChapter, openView,
    tune: () => { setBusy(true); startTalk(client, { book: id }).catch((e: Error) => onSaved(e.message)).finally(() => setBusy(false)) },
  }
  const askProblems = (chapter?: number) => { const c = chapter === undefined ? undefined : book.chapters[chapter]!.title
    askAgent(c ? t(`공부 주제 「${book.title}」의 「${c}」 장을 공부한 뒤 확인할 문제를 다섯 개 내 주세요. 장의 학습 목표와 노트를 바탕으로 내고 「문제와 복습」에 넣어 주세요.`, `Make five problems to check what I learned in the chapter "${c}" of the study topic "${book.title}". Base them on its goals and notes, and add them to Problems and review.`)
      : t(`공부 주제 「${book.title}」에서 끝냈거나 공부 중인 장의 문제를 다섯 개 내 주세요. 틀렸던 문제가 있으면 그 부분을 더 물어보고, 「문제와 복습」에 넣어 주세요.`, `Make five problems from the chapters I finished or am studying in "${book.title}". Ask more about what I got wrong, and add them to Problems and review.`)) }
  const quizActs: ProblemActs = {
    data: quiz, error: quizError, busy, ask: askProblems,
    ...(isPaused(solving) && { paused: solving }),
    // 이어서 풀 때는 닫아 둔 대화를 다시 열지 않는다
    start: (run) => { if (run !== solving) begin(run); go({ page: 'study', book: id, view: 'solve', ...(run.set && { set: run.set }) }) },
    add: (chapter) => { if (quiz) setAsking({ ...(chapter !== undefined && { chapter }) }); else onSaved(quizError ?? t('읽는 중입니다', 'Still reading')) },
    edit: (problem) => setAsking({ problem }),
    change: async (f) => { setBusy(true); try { setQuiz(await f()); return true } catch (e) { onSaved(e instanceof Error ? e.message : String(e)); load(); return false } finally { setBusy(false) } },
  }
  const problemDialog = asking && quiz && <ProblemDialog book={book} data={quiz} {...asking} onClose={() => setAsking(null)} onSaved={setQuiz} />
  if (view === 'outline') return (
    <div className={cx('kh-layout st-layout', !rightOpen && 'no-right')}>
      <div className="st-talk" data-ui="공부 주제">
        <Head book={book} phone={phone} onEdit={() => setDialog('edit')} />
        <AdjustView book={book} talk={talk} busy={busy} onStart={acts.tune} onSaved={onSaved} onDone={() => { load(); go({ page: 'study', book: id }) }} />
      </div>
      {rightOpen && <TalkPanel talk={talk} name={book.title} onSaved={onSaved} />}
      {dialog === 'edit' && <TopicDialog book={book} onClose={() => setDialog(null)} onDone={(_, b) => { setDialog(null); if (b) setBook(b); studyChanged(); onSaved(t('저장했습니다', 'Saved')) }} />}
    </div>
  )
  const groups = groupsOf(book.chapters), brief = studyBrief(book)
  const resume = () => { openChapter(at); setGoOn((n) => n + 1) }
  if (solve) {
    const panel = <SolvePanel book={book} data={quiz} run={solving} talk={solveTalk} onSaved={onSaved} onChat={(chat) => putRun(solving.id, (r) => ({ ...r, chat }))} />
    return (
      <div className={cx('kh-layout st-layout', !rightOpen && 'no-right')}>
        <div className="st-solve-page" data-ui="공부 주제">
          <SolveView book={book} data={quiz} run={solving} phone={phone} {...(beside && { talk: solveTalk })} problemMenu={problemMenu(book, quizActs)}
            onRun={(f) => putRun(solving.id, f)} onOpen={() => { if (!isPaused(solving)) setSolving(null); openView('quiz') }}
            onTry={async (b) => { try { const r = await studyApi.tried(id, b); setQuiz(r.problems); studyChanged(); return r.next } catch (e) { onSaved(e instanceof Error ? e.message : String(e)); return null } }} />
          {phone && <SolveDock key={solving.id} run={solving} talk={solveTalk} panel={panel} />}
        </div>
        {rightOpen && !phone && <InfoOrAgent ui="화면 정보" onSaved={onSaved} agent={panel}><ScreenInfo page="study" name={book.title} /></InfoOrAgent>}
        {problemDialog}
      </div>)
  }
  const outline = <Outline book={book} groups={groups} at={at} sel={sel} acts={acts} due={quiz?.review.length ?? 0} tuning={talk ? (talk.card ? 'card' : 'open') : undefined} onEdit={() => setDialog('outline')} />
  const main = (
    <div className={cx('scroll st-topic-page', detail && 'detail')} data-ui="공부 주제">
      {!detail && <>
        <Head book={book} reviewed={lastTry(quiz)} phone={phone} folded={folded} onFold={setFolded} onEdit={() => setDialog('edit')} />
        <Top book={book} at={at} groups={groups} folded={folded && book.chapters.length > 0} sel={sel} acts={acts} quiz={quizActs} onResume={resume} />
      </>}
      <div className="st-split">
        {phone ? !detail && outline : tocSlot && createPortal(outline, tocSlot)}
        {(!phone || detail || !book.chapters.length) && <div ref={pane} className="st-pane" data-ui="주제 내용">
          {sel === 'about' ? <AboutView book={book} acts={acts} name={phone ? '' : VIEW_NAME.about} />
            : sel === 'refs' ? <RefsView book={book} acts={acts} name={phone ? '' : VIEW_NAME.refs} />
              : sel === 'plan' ? <PlanView book={book} acts={acts} name={phone ? '' : VIEW_NAME.plan} />
                : sel === 'quiz' ? <ProblemsView book={book} acts={quizActs} name={phone ? '' : VIEW_NAME.quiz} />
                : sel === 'solve' ? null
                : sel === null ? <div className="st-detail st-hollow" data-ui="목차 없음"><b>{t('목차부터 정합니다', 'Start with the outline')}</b><p>{t('공부할 범위와 단위를 장으로 나눕니다. 책으로 공부하면 책의 차례에서 시작해도 됩니다.', 'Split what you will study into chapters. If you study from a book, its table of contents is a good start.')}</p>
                  <span className="st-hollow-acts"><Button data-ui="목차 적기" onClick={() => setDialog('outline')}>{t('직접 적기', 'Write it')}</Button><Button primary data-ui="목차 조율" disabled={busy} onClick={acts.tune}>{t('에이전트와 정하기', 'Set it with an agent')}</Button></span></div>
                  : <ChapterView key={sel} book={book} groups={groups} at={sel} phone={phone} goOn={goOn} acts={acts} problems={quizActs} />}
        </div>}
      </div>
    </div>
  )
  return (
    <div className={cx('kh-layout st-layout', !rightOpen && 'no-right')}>
      {main}
      {rightOpen && <InfoOrAgent ui="화면 정보" onSaved={onSaved}
        agent={<AgentPanel rid={LIBRARY_RID} note={{ kind: 'file', file: `study/${id}.yaml`, title: book.title, ...(brief && { brief }) }} onSaved={onSaved} />}>
        <ScreenInfo page="study" name={book.title} />
      </InfoOrAgent>}
      {dialog === 'edit' && <TopicDialog book={book} onClose={() => setDialog(null)} onDone={(_, b) => { setDialog(null); if (b) setBook(b); studyChanged(); onSaved(t('저장했습니다', 'Saved')) }} />}
      {problemDialog}
      {dialog === 'outline' && <OutlineDialog book={book} onClose={() => setDialog(null)} onDone={(b) => { setDialog(null); setBook(b); studyChanged(); onSaved(t('저장했습니다', 'Saved')) }} />}
    </div>
  )
}

/** 마지막으로 문제를 푼 날. 노트의 복습은 다시 읽을 때 목록에서 센다 */
const lastTry = (d: StudyProblems | null) => d?.problems.flatMap((p) => p.on ?? []).sort().at(-1)

/** onFold가 없으면 접을 칸이 없는 화면이다 (목차 조율) */
function Head({ book, reviewed, phone, folded, onFold, onEdit }: { book: StudyBook; reviewed?: string; phone: boolean; folded?: boolean; onFold?(v: boolean): void; onEdit(): void }) {
  const n = book.chapters.length, done = book.chapters.filter((c) => c.state === '끝').length, last = laterOf(lastOf(book.chapters), reviewed)
  const from = useProjects()?.find((p) => p.id === book.from)
  return (
    <header className="st-head" data-ui="공부 주제 머리">
      {/* 폰은 상단바가 제목이고, 고치기는 상단바의 ⋯에 있다 */}
      {!phone && <h2 className="st-h st-book-h"><span className="st-h-name">{book.title}</span>{book.archived && <Tag>{t('보관', 'Archived')}</Tag>}<span className="sp" />
        <IconButton data-ui="공부 주제 고치기" data-tip={t('이름 · 날짜 수정', 'Edit name and date')} aria-label={t('이름 · 날짜 수정', 'Edit name and date')} onClick={onEdit}>{Icon.pencil}</IconButton>
        <MoreMenu ui="공부 주제 메뉴" tip={t('보관 · 삭제', 'Archive, delete')} items={topicItems(book, leave)} /></h2>}
      {book.summary ? <p className="st-sum memo-text"><MemoLine text={book.summary} /></p> : <TextButton sm muted className="st-sum-add" onClick={onEdit}>＋ {t('설명 적기', 'Describe this topic')}</TextButton>}
      {n > 0 && <div className="st-meta">
        <span className="st-prog"><Bar value={percent(done, n)} />{t(`${done}/${n}장`, `${done}/${n} ch.`)}</span>
        {book.due && <span>{dueName(book.due)} · {dueLeft(book.due)}</span>}
        {last && <span>{t('마지막 공부', 'Last studied')} {dayName(last)}</span>}
        {book.from && <span className="st-from">{t('출처', 'From')} {from ? <TextButton title={from.title} onClick={() => go({ page: 'overview', rid: from.id })}>{from.title}</TextButton> : book.from}</span>}
        {onFold && <TextButton sm muted className="st-fold-top" data-ui="위 칸 접기" aria-expanded={!folded} onClick={() => onFold(!folded)}>{folded ? t('펼치기', 'Expand') : t('접기', 'Collapse')}<span className={cx('st-chev', !folded && 'up')} aria-hidden>⌄</span></TextButton>}
      </div>}
    </header>
  )
}

/** 다음에 할 것 · 읽을 것 · 할 일 · 복습. 접으면 다음에 할 장과 수만 한 줄로 */
function Top({ book, at, groups, folded, sel, acts, quiz, onResume }: { book: StudyBook; at: number; groups: Group[]; folded: boolean; sel: StudyView | number | null; acts: TopicActs; quiz: ProblemActs; onResume(): void }) {
  const due = quiz.data?.review ?? [], onQuiz = sel === 'quiz' || sel === 'solve'
  const now = book.chapters[at], nameAt = (i: number) => { const x = groups.flatMap((g) => g.chapters).find((y) => y.at === i)!; return chapterName(x.c.title, x.no) }
  const next = book.chapters.findIndex((c, i) => i > at && c.state !== '끝')
  const lists = [['read', '위의 읽을 것', t('읽을 것', 'Reading'), t('모두 읽었습니다.', 'All read.')], ['do', '위의 할 일', t('할 일', 'To do'), t('모두 마쳤습니다.', 'All done.')]] as const
  const button = now && <Button primary sm={folded} className="st-resume" data-ui="다음 장 열기" onClick={onResume}>{Icon.play}{now.state === '읽는 중' ? t('이어서 하기', 'Continue') : t('시작하기', 'Start')}</Button>
  const all = t('모든 장을 마쳤습니다', 'All chapters are finished')
  if (folded) return (
    <div className="st-slim" data-ui="접은 위 칸"><span className="muted">{t('다음에 할 것', 'Up next')}</span><b title={now?.title}>{now ? <TitleText text={nameAt(at)} /> : all}</b><span className="sp" />
      {lists.map(([k, , name]) => <TextButton key={k} on={sel === 'plan'} onClick={() => acts.openView('plan')}>{name} <span className="muted">{itemsOf(book, k).filter((x) => !x.x.done).length}</span></TextButton>)}<TextButton on={onQuiz} data-ui="접은 복습" onClick={() => acts.openView('quiz')}>{REVIEW} <span className="muted">{due.length}</span></TextButton>{button}</div>)
  return (
    <div className="st-top" data-ui="위 칸">
      <section className="st-tile next" data-ui="다음에 할 것"><span className="st-tile-h"><b>{t('다음에 할 것', 'Up next')}</b></span>
        {now ? <><b className="st-next" title={now.title}><TitleText text={nameAt(at)} /></b><p>{whyOf(now)}</p>
          <span className="st-next-foot">{next >= 0 ? <small title={book.chapters[next]!.title}>{t('그다음', 'Then')} <TitleText text={nameAt(next)} /></small> : <span className="sp" />}{button}</span></>
          : book.chapters.length ? <><b className="st-next">{all}</b><p>{t('틀린 문제를 다시 풀고 복습을 이어 갑니다.', 'Retry what you got wrong and keep reviewing.')}</p></>
            : <><b className="st-next">{t('목차 정하기', 'Set the outline')}</b><p>{t('공부할 범위를 정하면 다음에 할 것을 안내합니다.', 'Once the scope is set, the next step shows here.')}</p></>}
      </section>
      {lists.map(([k, ui, name, none]) => { const items = itemsOf(book, k), left = items.filter((x) => !x.x.done)
        return <section key={k} className={cx('st-tile', sel === 'plan' && 'on', !left.length && 'no-items')} data-ui={ui}>
          <button type="button" className="st-tile-h" onClick={() => acts.openView('plan')}><b>{name}</b>{left.length > 0 && <span>{left.length}</span>}<i aria-hidden>›</i></button>
          {left.length ? left.slice(0, TOP).map((x) => <ItemRow key={`${x.chapter}/${x.index}`} item={x} list={k} acts={acts} short />) : <p className="st-none">{items.length ? none : t('없음', 'None')}</p>}
        </section> })}
      <section className={cx('st-tile', onQuiz && 'on', !due.length && 'no-items')} data-ui="위의 복습">
        <button type="button" className="st-tile-h" onClick={() => acts.openView('quiz')}><b>{REVIEW}</b>{due.length > 0 && <span>{due.length}</span>}<i aria-hidden>›</i></button>
        {due.length ? <>{due.slice(0, TOP).map((x) => <p key={`${x.kind}/${x.id}`} className="st-due" title={x.title}><TitleText text={x.title} /></p>)}<Button sm className="st-due-go" data-ui="위의 복습 시작" onClick={() => quiz.start(reviewRun(quiz.data!))}>{t('복습 시작', 'Start review')}</Button></> : <p className="st-none">{t('오늘은 없음', 'None today')}</p>}
      </section>
    </div>
  )
}

function Outline({ book, groups, at, sel, acts, due, tuning, onEdit }: { book: StudyBook; groups: Group[]; at: number; sel: StudyView | number | null; acts: TopicActs; /** 오늘 복습할 것의 수 */ due: number; /** 조율하는 중이면: card = 답할 제안이 있다 */ tuning?: 'open' | 'card'; onEdit(): void }) {
  const phone = usePhone()
  const many = groups.length > 1
  // 과목이 둘 이상이면 지금 공부하는 장과 연 장이 든 과목만 펼친다. 누르면 그 뒤로는 누른 대로
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [adding, setAdding] = useState(false)
  const last = groups.at(-1)?.name
  const holds = (g: Group, i: number) => g.chapters.some((x) => x.at === i)
  const isOpen = (g: Group) => open[g.name ?? ''] ?? (holds(g, Math.max(0, at)) || (typeof sel === 'number' && holds(g, sel)))
  const nav = (v: StudyView, n?: string | number) => <button type="button" className={cx('st-row', (sel === v || (v === 'quiz' && sel === 'solve')) && 'on')} aria-current={sel === v ? 'page' : undefined} data-ui="공부 주제 줄" data-ui-item={VIEW_NAME[v]} onClick={() => acts.openView(v)}><span className="st-title">{VIEW_NAME[v]}</span>{!!n && <span className="st-n">{n}</span>}</button>
  return (
    <nav className="st-outline" aria-label={t('주제와 목차', 'Topic and outline')} data-ui="공부 목차">
      <div className="st-views">{nav('about')}{nav('refs', book.refs.length)}{nav('quiz', due > 0 ? t(`오늘 ${due}`, `${due} today`) : '')}</div>
      {/* 사이드바에서는 보기의 이름이 이미 「목차」라 여기서는 「장」이라고 적는다 (2027-01-02 사용자 말). 폰은 보기 단추가 없어 「목차」다 */}
      <header className="st-outline-h"><b>{phone ? t('목차', 'Outline') : t('장', 'Chapters')}</b>{book.chapters.length > 0 && <span className="muted">{phone ? t(`${book.chapters.length}장`, `${book.chapters.length} ch.`) : book.chapters.length}</span>}<span className="sp" />
        {book.chapters.length > 0 && <IconButton sm on={adding} aria-expanded={adding} data-ui="장 더하기" data-tip={t('장 추가', 'Add a chapter')} aria-label={t('장 추가', 'Add a chapter')} onClick={() => setAdding(!adding)}>{Icon.plus}</IconButton>}
        {book.chapters.length > 0 && <IconButton sm data-ui="목차 고치기" data-tip={t('목차 수정', 'Edit the outline')} aria-label={t('목차 수정', 'Edit the outline')} onClick={onEdit}>{Icon.pencil}</IconButton>}</header>
      {adding && <AddLine label={t('장 이름', 'Chapter name')} placeholder={last ? t(`「${last}」의 끝에 추가`, `Add to the end of "${last}"`) : t('장 이름', 'Chapter name')} onClose={() => setAdding(false)}
        onAdd={(title) => acts.save({ chapters: [...book.chapters.map(chapterBody), { title, ...(last && { group: last }), state: '아직', concepts: [] }] })} />}
      <div className="st-chapters-list">
        {book.chapters.length === 0 && <p className="st-none">{t('아직 장이 없습니다.', 'No chapters yet.')}</p>}
        {groups.map((g, gi) => { const shown = !many || isOpen(g)
          return <div key={g.name ?? ''}>
            {many && <button type="button" className="st-row st-group" aria-expanded={shown} data-ui="과목 줄" data-ui-item={g.name ?? ''} onClick={() => setOpen((o) => ({ ...o, [g.name ?? '']: !shown }))}><span className="tree-chev" aria-hidden><span>›</span></span>
              <b title={g.name}>{g.name ? `${gi + 1}. ${g.name}` : t('과목 없음', 'No part')}</b><span className="st-n">{g.chapters.filter((x) => x.c.state === '끝').length}/{g.chapters.length}</span></button>}
            {shown && g.chapters.map(({ c, at: i, no }) => (
              <button key={i} type="button" className={cx('st-row', many && 'in', sel === i && 'on')} aria-current={sel === i ? 'page' : undefined} title={c.title} data-ui="장 줄" data-ui-item={c.title} onClick={() => acts.open(i)}>
                <Mark state={c.state} /><span className="st-title"><TitleText text={chapterName(c.title, no)} /></span>{c.concepts.some((n) => n.studying || n.copy) && <span className="st-n" data-ui="다듬는 중">{polishSay(c.concepts.filter((n) => n.studying || n.copy).length)}</span>}{c.state === '끝' && lastOf([c]) && <span className="st-n">{dayName(lastOf([c])!)}</span>}</button>))}
          </div> })}
        {/* 장의 목록에서 뺀 공부 노트: 지식에도 없으므로 여기서만 찾는다 (명세 175) */}
        {!!book.loose?.length && <div className="st-loose" data-ui="장에 없는 공부 노트"><span className="st-cap">{t('장에 없는 공부 노트', 'Study notes in no chapter')}</span>
          <div className="st-chips">{book.loose.map((n) => <LinkChip key={n.id} kind="draft" title={n.title} onClick={() => go(noteRoute(n.id, book.id))}>{n.title}</LinkChip>)}</div></div>}
      </div>
      {book.chapters.length > 0 && <footer className="st-outline-f">{tuning === 'card' && <span className="turn-dot" aria-hidden />}<Button sm data-ui="목차 조율" disabled={acts.busy} onClick={acts.tune}>{tuning === 'card' ? t('목차 제안 보기', 'See the proposal') : tuning ? t('목차 조율 이어서 하기', 'Continue adjusting') : t('에이전트와 목차 조율', 'Adjust with an agent')}</Button></footer>}
    </nav>
  )
}
