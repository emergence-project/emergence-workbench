import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { WidgetAmount, WidgetPeriod, WidgetPlace, WidgetView } from '@rw/core'
import { PaperTitle, titleText } from './PaperTitle'
import { DocCard, type DocPreview } from './DocCard'
import { CardTurn } from './parts/Card'
import { InfoOrAgent } from './AgentSide'
import { figuresApi, LIBRARY_SCOPE, papersApi, type FigureBrief, type LibraryInfo, type PaperBrief, type PaperPick, type PaperRecommend, type PaperRow } from './api'
import { FIGURES_CHANGED, useFigureList } from './figureEmbed'
import { AddFigure, FigureCard, FigureFind, scopeTitle, showFigure, showRecentFigures } from './FiguresPage'
import { LibraryStorage, StoreLine } from './LibraryStorage'
import { PaperFind, shortAuthors } from './PaperFind'
import { PAPERS_CHANGED } from './PaperInfo'
import { showPaper } from './paperPick'
import { readPaper } from './PaperRead'
import { relativeTime } from './format'
import { go, href, type Route } from './router'
import { plural, t } from './i18n'
import { NoLibraryActions } from './LibraryLink'
import { Empty } from './parts/Empty'
import { Button, IconButton, TextButton } from './parts/Button'
import { PickChip } from './parts/PickChip'
import { Icon } from './icons'
import { WidgetGrid } from './parts/WidgetGrid'
import { WidgetBox } from './parts/WidgetBox'
import { usePapers } from './projectQueries'
import { libraryDefs } from './libraryLayouts'
import { inPeriod, ListWidget, periodNote, StatWidget, useFit, type StatRow } from './LibraryWidgets'
import { Banner } from './parts/Banner'
import { LibraryAgent } from './LibraryAgent'

/**
 * 논문 · 그림 첫 화면 (라이브러리 L2, 설계 결정 2026-10-06 "라이브러리 첫 화면"). 12/6부터 위젯 격자(parts/WidgetGrid.tsx, 배치는 설정 ui.layouts.papers · figures).
 * 지식 첫 화면(KnowledgeHome.tsx)과 같은 틀(.kh-*): 머리줄 없이 맨 위 찾기 칸(11/29, 사이드바에서 옮김), 최근 것(카드, 맨 앞은 점선 더하기 카드),
 * 왼쪽 점검(사용자 차례, 주황 수, 0인 줄은 숨김) · 오른쪽 통계(0이면 흐리게). 점검 · 통계 줄은 목록을 그 거르기로 연다.
 * 오른쪽 사이드바는 라이브러리 정보(LibraryStorage, 위젯이 아님). 숫자는 서버가 한 번에 센다(GET /api/papers/brief · /api/figures/brief).
 */

const RECENT = 12

/** 첫 화면 틀: 맨 위 알림, 위젯 격자, 오른쪽 라이브러리 정보 */
function Home({ ui, banners, grid, rightOpen, side, onSaved }: { ui: string; banners?: ReactNode; grid: ReactNode; rightOpen: boolean; side: ReactNode; onSaved(m: string): void }) {
  return (
    <main className="kn-page kh-page" data-ui={ui}>
      <div className={`kh-layout${rightOpen ? '' : ' no-right'}`}>
        <div className="scroll kh-main">
          {banners}
          {grid}
        </div>
        {/* 오른쪽 사이드바: 제목줄 단추 · ⌥⌘\로 여닫는다 (지식과 같은 기억) */}
        {rightOpen && <InfoOrAgent ui="라이브러리 정보" onSaved={onSaved} agent={<LibraryAgent onSaved={onSaved} />}>{side}</InfoOrAgent>}
      </div>
    </main>
  )
}
const countError = (error: string | null) => error && <Banner danger>{t('첫 화면 숫자를 읽지 못했습니다', 'Could not read the counts for this page')}: {error}</Banner>
/** 위젯 배치 (설정 ui.layouts의 그 화면 종류)와 바꾸기 */
interface LayoutProps { layout?: readonly WidgetPlace[]; onLayout(next: WidgetPlace[] | undefined): void }

/** 서버가 센 숫자를 읽고, 목록이 바뀌면(더하기 · 바깥에서 고침) 다시 읽는다 */
function useBrief<T>(load: () => Promise<T>, event: string, info: unknown): [T | null, string | null, () => void] {
  const [brief, setBrief] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const read = useCallback(() => { load().then((b) => { setBrief(b); setError(null) }).catch((e: Error) => setError(e.message)) }, [load])
  useEffect(() => {
    read()
    window.addEventListener(event, read)
    return () => window.removeEventListener(event, read)
  }, [read, event, info])
  return [brief, error, read]
}

const loadPapers = () => papersApi.brief(RECENT)
/** 좁은 카드의 저자: 첫 저자만 (나머지는 가리키면) */
const firstAuthor = (a: string[]) => (a.length > 1 ? t(`${a[0]} 외`, `${a[0]} et al.`) : a[0] ?? '')
/** 논문 카드의 미리보기: 이 맥에 PDF가 있으면 첫 쪽, 없으면(클라우드 · PDF 없음) 표지처럼 제목 · 저자 · 저널 · 연도 */
function paperPreview(p: PaperRow): DocPreview {
  const text = [titleText(p.title), p.authors.join(', '), [p.venue, p.year].filter(Boolean).join(' · ')].filter(Boolean).join('\n')
  return p.pdf.where === 'local' ? { pdf: `${papersApi.pdfUrl(p.key)}?peek=1`, text } : { text, plain: true }
}
const folderName = (p: string) => p.split('/').filter(Boolean).pop() ?? p
const SHOW = 6
const pickWhen = (p: PaperPick) => (p.date ? `${Number(p.date.slice(5, 7))}/${Number(p.date.slice(8, 10))}` : p.year)

/**
 * 논문 첫 화면 (10/31 시안 1절, 12/6 위젯 격자): 찾기, 아래 왼쪽 최근 확인한 논문 · 오른쪽 추천 논문, 그 아래 점검 · 통계(12/6 사용자 결정으로 다시 둠).
 * 답이 온 질문은 최근 확인한 논문 맨 앞(주황 수)과 점검에. 더할 수 있는 위젯은 프로젝트별 논문.
 */
export function PapersHome({ info, rightOpen, onSaved, layout, onLayout }: { info: LibraryInfo | null; rightOpen: boolean; onSaved(m: string): void } & LayoutProps) {
  const [b, error] = useBrief<PaperBrief>(loadPapers, PAPERS_CHANGED, info)
  // 찾기 (10/31 시안 1절): 라이브러리 묶음은 글을 처음 쓸 때 목록을 한 번 받아 거른다
  const [q, setQ] = useState('')
  const [all, setAll] = useState<PaperRow[] | null>(null)
  useEffect(() => { if (q.trim() && !all) void papersApi.list().then((l) => setAll(l.papers)).catch(() => setAll([])) }, [q, all])
  useEffect(() => { const reset = () => setAll(null); window.addEventListener(PAPERS_CHANGED, reset); return () => window.removeEventListener(PAPERS_CHANGED, reset) }, [])
  const clouds = (kind: 'icloud' | 'drive') => {
    const f = (b?.folders ?? []).filter((x) => x.cloud === kind)
    return f.length ? f.map((x) => <StoreLine key={x.path} title={x.path}>{t('PDF 폴더', 'PDF folder')} {folderName(x.path)}</StoreLine>) : <StoreLine idle>{t('PDF 폴더 연결 안 함', 'No PDF folder connected')} <TextButton onClick={() => go({ page: 'settings', part: 'library-papers' })}>{t('연결하기', 'Connect')}</TextButton></StoreLine>
  }
  const list = (filter: string) => () => go({ page: 'shelf', filter })
  const check: StatRow[] | null = b && [
    { key: 'folder', label: 'PDF 폴더 정하기', text: t('PDF 폴더 정하기', 'Choose a PDF folder'), tip: t('PDF를 찾고 받아 둘 iCloud · Google Drive 폴더가 아직 없습니다', 'There is no iCloud or Google Drive folder yet for finding and saving PDFs'), count: b.check.noFolder ? 1 : 0, go: () => go({ page: 'settings', part: 'library-papers' }) },
    { key: 'answered', label: '답이 온 질문', text: t('답이 온 질문', 'Answered questions'), tip: t('Claude가 답한 논문 질문 가운데 아직 끝내지 않은 것', 'Paper questions Claude answered that are not marked done yet'), count: b.check.answered, go: list('answered') },
  ]
  const stats: StatRow[] | null = b && [
    ...(b.stats.unclassified !== undefined ? [{ key: 'unclassified', label: '분류 없음', text: t('분류 없음', 'No subject'), tip: t('분류 나무의 ID가 없는 자료', 'Items without an ID from the subject tree'), count: b.stats.unclassified, go: list('unclassified') }] : []),
    { key: 'nopdf', label: 'PDF 없음', text: t('PDF 없음', 'No PDF'), tip: t('PDF 폴더에 <bib 키>.pdf가 없는 논문', 'Papers with no <bib key>.pdf in the PDF folder'), count: b.stats.noPdf, go: list('nopdf') },
    { key: 'arxiv', label: 'arXiv로 받을 수 있음', text: t('arXiv로 받을 수 있음', 'Available on arXiv'), tip: t('PDF는 없지만 arXiv 번호가 있는 논문', 'Papers with no PDF but with an arXiv number'), count: b.stats.arxiv, go: list('arxiv') },
    { key: 'none', label: '프로젝트에 안 묶임', text: t('프로젝트에 안 묶임', 'Not linked to a project'), tip: t('어느 프로젝트에도 표시되지 않은 논문', 'Papers not marked for any project'), count: b.stats.unlinked, go: list('none') },
    { key: 'paper', label: '논문', text: t('논문', 'Papers'), tip: t('책이 아닌 항목', 'Entries that are not books'), count: b.stats.papers, go: list('paper') },
    { key: 'book', label: '책', text: t('책', 'Books'), tip: t('bib 종류가 book · inbook · incollection · booklet인 항목', 'Entries of bib type book · inbook · incollection · booklet'), count: b.stats.books, go: list('book') },
  ]
  const defs = libraryDefs('papers', {
    find: () => <div className="lh-find"><PaperFind value={q} onChange={setQ} papers={all ?? []} projects={b?.projects ?? []} onSaved={onSaved} /></div>,
    opened: (p) => <OpenedPapers b={b} error={error} period={p.period} amount={p.amount} view={p.view} />,
    recommend: () => <RecommendPapers info={info} onSaved={onSaved} />,
    check: () => <StatWidget ui="점검" rowUi="점검 줄" turn rows={check} title={t('점검', 'Check')} empty={t('지금 확인할 것이 없습니다.', 'Nothing to review now.')} />,
    stats: () => <StatWidget ui="통계" rowUi="통계 줄" rows={stats} title={t('통계', 'Stats')} note={b ? t(`${b.total}편`, `${b.total}`) : undefined} />,
    projects: () => <PaperProjectsWidget projects={b?.projects ?? null} />,
  })
  return (
    <Home ui="논문 첫 화면" rightOpen={rightOpen} onSaved={onSaved}
      banners={<>{countError(error)}{b && !b.library && <Banner>{t('공용 라이브러리 폴더가 아직 없습니다. ', 'No shared library folder yet. ')}<NoLibraryActions /></Banner>}</>}
      grid={<WidgetGrid defs={defs} layout={layout} onLayout={onLayout} ui="논문 첫 화면 위젯" />}
      side={<LibraryStorage info={info} section="papers" git={b ? t(`논문 ${b.total}편`, plural(b.total, 'paper')) : undefined} icloud={clouds('icloud')} drive={clouds('drive')} />} />
  )
}

/** 최근 확인한 논문 위젯: 답이 온 질문이 있는 것 먼저, 그다음 연 순. 카드(PDF 첫 쪽) 또는 목록 */
function OpenedPapers({ b, error, period, amount, view }: { b: PaperBrief | null; error: string | null; period: WidgetPeriod; amount: WidgetAmount; view: WidgetView }) {
  const all = b?.opened.slice(0, amount === 'fit' ? SHOW : amount) ?? []
  // 답이 온 질문이 있는 논문은 기간과 상관없이 (사용자 차례)
  const opened = all.filter((p) => p.answered > 0 || inPeriod(p.opened, period))
  const answered = opened.some((p) => p.answered > 0)
  const fit = useFit(opened.length, `${view}|${opened.map((p) => p.key).join(' ')}`)
  return (
    <section className="kh-sec" data-ui="최근 확인한 논문">
      <h2 className="kh-h">{answered && <span className="turn-dot kh-dot" aria-hidden />}<TextButton inherit className="lh-h-link" title={t('목록에서 모두 보기', 'See all in the list')} onClick={() => go({ page: 'shelf', list: true })}>{t('최근 확인한 논문', 'Recently checked papers')}</TextButton>{periodNote(period) && <span className="kh-h-n">{periodNote(period)}</span>}<span className="sp" />{fit.toggle}</h2>
      {!b && !error && <Empty className="kh-empty">{t('불러오는 중…', 'Loading…')}</Empty>}
      {b && opened.length === 0 && <Empty className="kh-empty">{all.length ? t('이 기간에 연 논문이 없습니다.', 'No papers opened in this period.') : t('아직 연 논문이 없습니다. 논문을 열면 여기에 열어 본 순서로 보입니다.', 'No papers opened yet. Papers you open show here, latest first.')}</Empty>}
      {/* 문서 카드 (11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A): 위 PDF 첫 쪽(이 컴퓨터에 있을 때), 아래 제목 · 첫 저자 · 연도 (연 때는 가리키면) */}
      {opened.length > 0 && view === 'cards' && <div ref={fit.ref} className={`doc-cards lh-doc-cards ${fit.cls}`}>
        {opened.slice(0, fit.n).map((p) => (
          <DocCard key={p.key} ui="최근 확인한 논문 줄" item={p.key} onOpen={() => showPaper(p.key)} preview={paperPreview(p)}
            title={<PaperTitle title={p.title} />} titleTip={titleText(p.title)} metaTip={[p.authors.join(', '), p.year, p.opened && t(`${relativeTime(p.opened)} 열었음`, `Opened ${relativeTime(p.opened)}`)].filter(Boolean).join(' · ')}
            turn={p.answered > 0 && <CardTurn tip={t(`답이 온 질문 ${p.answered}`, `${p.answered} answered`)} />}
            meta={p.answered > 0
              // 사용자 차례(답이 온 질문)는 상단줄 맨 앞 점, 수는 하단줄 글. 좁아도 잘리지 않게 연도 · 연 때 대신
              ? <><span>{t(`답이 온 질문 ${p.answered}`, `${p.answered} answered`)}</span>{p.authors.length > 0 && <span className="kcard-fill">{firstAuthor(p.authors)}</span>}</>
              : <>{p.authors.length > 0 && <span className="kcard-fill">{firstAuthor(p.authors)}</span>}{p.year && <span>{p.year}</span>}</>} />
        ))}
      </div>}
      {opened.length > 0 && view === 'list' && <div ref={fit.ref} className={`kh-rows ${fit.cls}`}>
        {opened.slice(0, fit.n).map((p) => (
          <button key={p.key} className="kh-row lh-row" data-ui="최근 확인한 논문 줄" data-ui-item={p.key} title={titleText(p.title)} onClick={() => showPaper(p.key)}>
            <span className="lh-row-text"><span className="kh-title"><PaperTitle title={p.title} /></span><span className="kh-subject">{[shortAuthors(p.authors), p.year].filter(Boolean).join(' · ')}</span></span>
            {p.answered > 0 ? <span className="rail-count" title={t(`답이 온 질문 ${p.answered}`, `${p.answered} answered`)}>{p.answered}</span> : <span className="kh-subject">{p.opened ? relativeTime(p.opened) : ''}</span>}
          </button>
        ))}
      </div>}
    </section>
  )
}

/** 추천 논문 위젯: 최근 열거나 더한 논문과 가까운 새 논문 (Semantic Scholar), 위에 관심 분야 칩 */
/**
 * 추천 논문 위젯. 논문 첫 화면과 홈(12/14 사용자 결정 「추천 논문」 시안 1-A)이 같이 쓴다.
 * home: 홈에서는 넣지 않는다. 줄의 「＋ 추가」 자리에 논문 아이콘을 두고, 누르면 논문 첫 화면으로 가서 거기서 넣는다
 */
/** 추천 기준 칩을 처음에 몇 개까지 보이나 */
const CHIPS = 6

export function RecommendPapers({ info, onSaved, home }: { info: LibraryInfo | null; onSaved(m: string): void; home?: boolean }) {
  const [rec, recError, reask] = useBrief<PaperRecommend>(papersApi.recommend, PAPERS_CHANGED, info)
  // 관심 분야 (11/20): 칩을 누르면 바로 적고 다시 묻는다. 답이 올 때까지 누른 대로 보인다
  const [picked, setPicked] = useState<string[] | null>(null)
  useEffect(() => setPicked(null), [rec])
  const chosen = picked ?? rec?.interests?.chosen ?? []
  const fieldName = (id: string) => rec?.interests?.choices.find((c) => c.id === id)?.name.split(' › ').pop() ?? id
  const isProject = (id: string) => id.startsWith('project:')
  // 칩이 많을 때 (12/14 사용자 질문 「프로젝트가 많으면?」): 처음 CHIPS개와 고른 칩만 보이고, 나머지는 「n개 더」로 편다
  const [allChips, setAllChips] = useState(false)
  const choices = rec?.interests?.choices ?? []
  const shownChoices = allChips ? choices : choices.filter((c, i) => i < CHIPS || chosen.includes(c.id))
  const hiddenChips = choices.length - shownChoices.length
  const toggleInterest = async (id: string) => {
    if (!rec?.interests) return
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]
    setPicked(next)
    try { await papersApi.setInterests(next, rec.interests.hash); reask() } catch (e) { setPicked(null); onSaved(e instanceof Error ? e.message : String(e)) }
  }
  const [busy, setBusy] = useState<string | null>(null)
  const add = async (id: string) => {
    setBusy(id)
    try {
      const r = await papersApi.add(id)
      window.dispatchEvent(new Event(PAPERS_CHANGED))
      onSaved(r.existed ? t(`이미 있는 논문입니다: ${r.key}`, `Paper already exists: ${r.key}`) : t(`더했습니다: ${r.key}`, `Added: ${r.key}`))
    } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  const picks = rec?.picks ?? []
  const fit = useFit(picks.length, picks.map((p) => p.id).join(' '))
  const title = t('추천 논문', 'Recommended papers')
  const note = rec && rec.seeds > 0 ? [chosen.length > 0 && t(`관심 분야 ${chosen.length}개`, plural(chosen.length, 'interest')), t(`내 논문 ${rec.seeds}편과 가까운 새 논문`, `New papers close to ${rec.seeds} of your papers`)].filter(Boolean).join(' · ') : undefined
  const body = (
    <>
      {/* 관심 분야: 라이브러리 분류(맨 위 분류)를 켜고 끈다. 아무것도 켜지 않으면 최근 연 · 더한 논문이 기준 */}
      {rec?.interests && rec.interests.choices.length > 0 && (
        <div className="lh-interests" data-ui="관심 분야" role="group" aria-label={t('관심 분야', 'Interests')}>
          {shownChoices.map((c) => (
            <PickChip key={c.id} on={chosen.includes(c.id)} title={isProject(c.id)
              ? chosen.includes(c.id) ? t('이 프로젝트를 추천 기준에서 제거', 'Stop basing recommendations on this project') : t('이 프로젝트에 묶인 내 논문을 추천 기준으로', 'Base recommendations on your papers linked to this project')
              : chosen.includes(c.id) ? t('이 분야를 추천 기준에서 제거', 'Stop basing recommendations on this subject') : t('이 분야의 내 논문을 추천 기준으로', 'Base recommendations on your papers in this subject')} onClick={() => void toggleInterest(c.id)}>{c.name}</PickChip>
          ))}
          {hiddenChips > 0 && <TextButton sm muted data-ui="관심 분야 더 보기" onClick={() => setAllChips(true)}>{t(`${hiddenChips}개 더`, `${hiddenChips} more`)}</TextButton>}
          {allChips && choices.length > CHIPS && <TextButton sm muted data-ui="관심 분야 접기" onClick={() => setAllChips(false)}>{t('접기', 'Collapse')}</TextButton>}
        </div>
      )}
      {!rec && !recError && <Empty className="kh-empty">{t('추천을 받는 중…', 'Getting recommendations…')}</Empty>}
      {recError && <Empty className="kh-empty">{t(`추천을 읽지 못했습니다: ${recError}`, `Could not read recommendations: ${recError}`)}</Empty>}
      {/* 받지 못한 까닭을 가른다: 연결 없음 | Semantic Scholar가 오류로 답함(429 = 요청이 많음). 서버는 받지 못한 뒤 5분 동안 다시 묻지 않는다 */}
      {rec?.offline && !recError && <Empty className="kh-empty">{rec.status
        ? t(`Semantic Scholar가 답하지 않아 추천을 받지 못했습니다 (HTTP ${rec.status}). 몇 분 뒤에 이 화면을 다시 열면 다시 묻습니다.`, `Semantic Scholar did not answer, so no recommendations (HTTP ${rec.status}). Open this page again in a few minutes to retry.`)
        : t('인터넷에 연결되지 않아 추천을 받지 못했습니다.', 'Not connected to the internet, so no recommendations.')}</Empty>}
      {rec && !rec.offline && rec.seeds === 0 && <Empty className="kh-empty">{rec.interests?.chosen.length
        ? t('고른 분야에 arXiv 번호나 DOI가 있는 논문이 없습니다. 다른 분야를 고르거나 모두 끄면 추천이 보입니다.', 'No paper in the chosen subjects has an arXiv number or DOI. Choose another subject or turn them all off to see recommendations.')
        : t('arXiv 번호나 DOI가 있는 논문을 더하면 추천이 보입니다.', 'Add a paper with an arXiv number or DOI to see recommendations.')}</Empty>}
      {rec && !rec.offline && rec.seeds > 0 && rec.picks.length === 0 && <Empty className="kh-empty">{t('지금 추천할 새 논문이 없습니다.', 'No new papers to recommend now.')}</Empty>}
      <div ref={fit.ref} className={`kh-rows ${fit.cls}`}>
        {picks.slice(0, fit.n).map((p) => (
          <div key={p.id} className="kh-row lh-row" data-ui="추천 논문 줄">
            <button className="lh-row-text lh-row-open" title={t('넣기 전에 열어 읽기', 'Open to read before adding')} onClick={() => readPaper(p)}><span className="kh-title"><PaperTitle title={p.title} /></span><span className="kh-subject">{p.from && <span className="lh-row-from" title={isProject(p.from) ? t('이 프로젝트에 묶인 내 논문과 가까운 논문', 'Close to your papers linked to this project') : t('이 분야의 내 논문과 가까운 논문', 'Close to your papers in this subject')}>{fieldName(p.from)}</span>}{[shortAuthors(p.authors), p.venue || (/^10\./.test(p.id) ? '' : 'arXiv'), pickWhen(p)].filter(Boolean).join(' · ')}</span></button>
            {home
              ? <IconButton sm muted href={href({ page: 'shelf' })} data-ui="라이브러리에서 보기" data-tip={t('논문 라이브러리에서 보기', 'See in the paper library')} aria-label={t(`논문 라이브러리에서 보기 — ${titleText(p.title)}`, `See in the paper library: ${titleText(p.title)}`)}>{Icon.papers}</IconButton>
              : <Button sm disabled={busy !== null} onClick={() => void add(p.id)}>{busy === p.id ? t('추가 중…', 'Adding…') : t('＋ 추가', '＋ Add')}</Button>}
          </div>
        ))}
      </div>
      {picks.length > 0 && <p className="kh-hint lh-source">{t('Semantic Scholar 추천', 'From Semantic Scholar')}</p>}
    </>
  )
  // 홈에서는 홈 위젯의 틀 (12/28): 제목이 논문 첫 화면을 연다
  if (home) return <WidgetBox ui="추천 논문" title={title} note={note} onOpen={() => go({ page: 'shelf' })} openTip={t('논문 라이브러리 열기', 'Open the paper library')} more={fit.toggle}>{body}</WidgetBox>
  return (
    <section className="kh-sec" data-ui="추천 논문">
      <h2 className="kh-h">{title}{note && <span className="kh-h-n">{note}</span>}<span className="sp" />{fit.toggle}</h2>
      {body}
    </section>
  )
}

/** 프로젝트별 논문 위젯 (더할 수 있음, 12/6): 프로젝트마다 묶은 논문 수. 누르면 그 프로젝트로 거른 목록 */
function PaperProjectsWidget({ projects }: { projects: PaperBrief['projects'] | null }) {
  const papers = usePapers().data?.papers
  const rows = projects && papers ? projects.map((p) => ({ ...p, n: papers.filter((x) => x.projects.includes(p.id)).length })).sort((a, b) => b.n - a.n) : null
  return <ListWidget ui="프로젝트별 논문" rowUi="프로젝트별 논문 줄" allUi="논문 모두 보기" title={t('프로젝트별 논문', 'Papers by project')} note={rows ? String(rows.length) : undefined}
    onAll={() => go({ page: 'shelf', list: true })} empty={t('프로젝트가 없습니다.', 'No projects yet.')}
    rows={rows && rows.map((p) => ({ key: p.id, title: p.title, item: p.title, end: p.n, go: () => go({ page: 'shelf', filter: `project:${p.id}` }) }))} />
}

const loadFigures = () => figuresApi.brief(RECENT)

export function FiguresHome({ info, rightOpen, onSaved, layout, onLayout }: { info: LibraryInfo | null; rightOpen: boolean; onSaved(m: string): void } & LayoutProps) {
  const [b, error] = useBrief<FigureBrief>(loadFigures, FIGURES_CHANGED, info)
  const list = (filter: string): Route => ({ page: 'figures', filter })
  const row = (key: string, label: string, text: string, tip: string, count: number): StatRow => ({ key, label, text, tip, count, go: () => go(list(key)) })
  const check: StatRow[] | null = b && [
    row('broken', '그림으로 못 바꾼 tikz', t('그림으로 못 바꾼 tikz', 'tikz that failed to render'), t('TeX로 그림(SVG)을 만들지 못한 tikz 원본. 원본을 고치면 다시 만듭니다', 'tikz sources that TeX could not turn into an SVG. Fixing the source renders it again'), b.check.broken),
  ]
  const stats: StatRow[] | null = b && [
    row('tikz', 'tikz', t('tikz', 'tikz'), t('tikz 원본(.tikz · .tex)', 'tikz sources (.tikz · .tex)'), b.stats.tikz),
    row('svg', 'svg', t('svg', 'svg'), t('svg 그림', 'svg figures'), b.stats.svg),
    row('photo', '사진', t('사진', 'Photos'), t('png · jpg 그림', 'png · jpg figures'), b.stats.photo),
    row('pdf', 'pdf', t('pdf', 'pdf'), t('pdf 그림', 'pdf figures'), b.stats.pdf),
    row('unused', '쓰는 노트 없음', t('쓰는 노트 없음', 'Not used in any note'), t('어느 노트도 ![[이름]]으로 쓰지 않는 그림', 'Figures no note uses with ![[name]]'), b.stats.unused),
    ...(b.stats.unclassified !== undefined ? [row('unclassified', '분류 없음', t('분류 없음', 'No subject'), t('분류 나무의 ID가 없는 자료', 'Items without an ID from the subject tree'), b.stats.unclassified)] : []),
  ]
  const idle = <StoreLine idle>{t('사진 · 스캔 폴더 연결 안 함', 'No photo or scan folder connected')} <TextButton onClick={() => go({ page: 'settings', part: 'library-figures' })}>{t('연결하기', 'Connect')}</TextButton></StoreLine>
  const defs = libraryDefs('figures', {
    find: () => <div className="kh-find"><FigureFind list={false} /></div>,
    recent: (p) => <RecentFigures b={b} period={p.period} amount={p.amount} view={p.view} onSaved={onSaved} />,
    check: () => <StatWidget ui="점검" rowUi="점검 줄" turn rows={check} title={t('점검', 'Check')} empty={t('지금 확인할 것이 없습니다.', 'Nothing to review now.')} />,
    stats: () => <StatWidget ui="통계" rowUi="통계 줄" rows={stats} title={t('통계', 'Stats')} note={b ? t(`${b.total}개`, `${b.total}`) : undefined} />,
    unused: () => <UnusedFigures b={b} />,
  })
  return (
    <Home ui="그림 첫 화면" rightOpen={rightOpen} onSaved={onSaved}
      // 논문 첫 화면 · 그림 목록과 같은 띠: 공용 라이브러리 폴더가 없으면 프로젝트 전용 그림만 보인다 (#1240)
      banners={<>{countError(error)}{info && !info.path && <Banner>{t('공용 라이브러리 폴더가 아직 없어 프로젝트 전용 그림만 보입니다. ', 'No shared library folder yet, so only project figures show. ')}<NoLibraryActions /></Banner>}</>}
      grid={<WidgetGrid defs={defs} layout={layout} onLayout={onLayout} ui="그림 첫 화면 위젯" />}
      side={<LibraryStorage info={info} section="figures" git={b ? t(`공용 그림 ${b.store.library}`, `Shared figures ${b.store.library}`) : undefined}
        gitMore={b && b.store.inProjects > 0 && <StoreLine title={t('프로젝트 전용 그림은 각 연구 저장소의 workbench/figures/에 있습니다', "Project figures are in each project repository's workbench/figures/")}>{t(`프로젝트 ${b.store.projects}곳 · ${b.store.inProjects}개`, `${plural(b.store.projects, 'project')} · ${b.store.inProjects}`)}</StoreLine>}
        icloud={idle} drive={idle} />} />
  )
}

/** 최근 더한 그림 위젯: 작은 카드(맨 앞은 점선 더하기 카드) 또는 목록, 칸에 들어가는 만큼 */
function RecentFigures({ b, period, amount, view, onSaved }: { b: FigureBrief | null; period: WidgetPeriod; amount: WidgetAmount; view: WidgetView; onSaved(m: string): void }) {
  const recent = (b?.recent ?? []).filter((f) => inPeriod(f.mtime, period)).slice(0, amount === 'fit' ? RECENT : amount)
  const fit = useFit(recent.length, `${view}|${recent.map((f) => f.id).join(' ')}`, 1)
  const add = <AddFigure look={view === 'cards' ? 'card' : 'row'} compact scope={LIBRARY_SCOPE} scopeLabel={t('공용', 'Shared')} onSaved={onSaved} onAdded={() => undefined} />
  return (
    <section className="kh-sec lh-wide" data-ui="최근 더한 그림">
      <h2 className="kh-h"><TextButton inherit className="lh-h-link" title={t('목록에서 최근 더한 순으로 보기', 'View the list newest first')} onClick={showRecentFigures}>{t('최근 더한 그림', 'Recently added figures')}</TextButton>{periodNote(period) && <span className="kh-h-n">{periodNote(period)}</span>}<span className="sp" />{fit.toggle}</h2>
      {view === 'cards'
        ? <div ref={fit.ref} className={`lh-cards fg ${fit.cls}`}>{add}{b && recent.slice(0, fit.n).map((f) => <FigureCard key={f.id} compact fig={f} scope={scopeTitle(b, f.scope)} onClick={() => showFigure(f.id)} />)}</div>
        : <div ref={fit.ref} className={`kh-rows ${fit.cls}`}>{add}{b && recent.slice(0, fit.n).map((f) => (
          <button key={f.id} className="kh-row" data-ui="최근 더한 그림 줄" data-ui-item={f.name} onClick={() => showFigure(f.id)}>
            <span className="kh-title">{f.name}</span><span className="kh-subject">{scopeTitle(b, f.scope)}</span><span className="kh-subject">{f.kind}</span>
          </button>
        ))}</div>}
      {b && recent.length === 0 && period !== 'all' && <Empty className="kh-empty">{t('이 기간에 더한 그림이 없습니다.', 'No figures added in this period.')}</Empty>}
    </section>
  )
}

/** 쓰는 노트 없는 그림 위젯 (더할 수 있음, 12/6): 어느 노트도 넣지 않은 그림, 최근 것부터 */
function UnusedFigures({ b }: { b: FigureBrief | null }) {
  const data = useFigureList()
  const rows = data ? data.figures.filter((f) => f.uses.length === 0).sort((x, y) => y.mtime - x.mtime) : null
  return <ListWidget ui="쓰는 노트 없는 그림" rowUi="쓰는 노트 없는 그림 줄" allUi="쓰는 노트 없는 그림 모두 보기" title={t('쓰는 노트 없는 그림', 'Figures no note uses')}
    note={b ? String(b.stats.unused) : undefined} onAll={() => go({ page: 'figures', filter: 'unused' })} empty={t('모든 그림을 노트가 씁니다.', 'Every figure is used in a note.')}
    rows={rows && rows.map((f) => ({ key: f.id, title: f.name, item: f.name, sub: b ? scopeTitle(b, f.scope) : undefined, go: () => showFigure(f.id) }))} />
}
