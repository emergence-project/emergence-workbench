import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { WidgetAmount, WidgetPeriod, WidgetPlace, WidgetView } from '@rw/core'
import { InfoOrAgent } from './AgentSide'
import { createPortal } from 'react-dom'
import { api, conceptsApi, learnApi, type ConceptBrief, type ConceptRow, type ConceptSameName, type ConceptCheck, type ConceptIssue, type IdCount, type LibraryInfo, type SubjectCount } from './api'
import { useAgentEdits } from './projectQueries'
import { askText } from './askText'
import { conceptCounts, pushRecent, readOpened, useKnowledge } from './ConceptNotes'
import { Icon } from './icons'
import { dayOf, lastSubject, mergeRecent } from './knowledgeRecent'
import { DocCard } from './DocCard'
import { AddRow } from './parts/AddRow'
import { KnowledgeFind } from './KnowledgeFind'
import { LibraryStorage, StoreLine } from './LibraryStorage'
import { go } from './router'
import { showKnowledgeList } from './knowledgeListState'
import { t, HERE, josa } from './i18n'
import { Empty } from './parts/Empty'
import { Button, TextButton } from './parts/Button'
import { WidgetGrid } from './parts/WidgetGrid'
import { libraryDefs } from './libraryLayouts'
import { inPeriod, ListWidget, periodNote, StatWidget, useFit, type StatRow } from './LibraryWidgets'
import { subjectTree } from './knowledgeSubjects'

/**
 * 지식 첫 화면 (라이브러리 L1, 설계 결정 2026-10-06 "라이브러리 첫 화면" · "지식 점검 기준"). 12/6부터 위젯 격자(parts/WidgetGrid.tsx, 배치는 설정 ui.layouts.knowledge).
 * 기본 배치는 그 전 화면 그대로: 맨 위 찾기 칸(11/9, 논문 첫 화면과 같은 칸), 최근 노트(연 것 · 고친 것을 한 목록, 문서 카드 격자 · 맨 앞 점선 카드 "＋ 개념노트 만들기", 11/30),
 * 왼쪽 점검(사용자 차례, 주황 수) · 오른쪽 통계(이상 종류). 더할 수 있는 위젯은 분류 · 지도 미리 보기.
 * 오른쪽 칸은 라이브러리 정보(저장 위치 · 라이브러리 관리, 위젯이 아님). 숫자는 서버 색인(GET /api/concepts/brief)에서 온다.
 */
export function KnowledgeHome({ info, rightOpen = true, layout, onLayout, onChanged, onSaved }: {
  info: LibraryInfo; rightOpen?: boolean; layout?: readonly WidgetPlace[]; onLayout(next: WidgetPlace[] | undefined): void; onChanged(): void; onSaved(msg: string): void
}) {
  const [brief, setBrief] = useState<ConceptBrief | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opened, setOpened] = useState<ConceptRow[]>([])
  // 에이전트 고침 (10/8): 검토할 개념노트 · 확인된 개념노트 고치기 요청. 점검에 한 줄씩
  const editList = useAgentEdits('library').data
  // 수정 검토 줄은 에이전트가 고친 개념노트와 내 문단에 대한 제안(승인 · 거절을 기다리는 것, 12/1)을 함께 센다: 둘 다 같은 화면에서 정한다
  const edits = { reviews: (editList?.reviews.length ?? 0) + (editList?.suggestions.length ?? 0), attempts: editList?.attempts.length ?? 0 }
  const load = useCallback(() => {
    conceptsApi.brief(RECENT_MAX).then((b) => { setBrief(b); setError(null) }).catch((e: Error) => setError(e.message))
    const ids = readOpened().map((x) => x.id)
    if (ids.length) conceptsApi.rows(ids).then(setOpened).catch(() => setOpened([]))
  }, [])
  // 라이브러리가 바뀌면(info) 다시 센다 — 바깥(에이전트 · 다른 편집기)에서 고친 것도 보이게
  useEffect(() => { load() }, [load, info])

  const check: StatRow[] | null = brief && [
    ...EDIT_ROWS.map((r) => ({ key: r.key, label: r.label, text: r.name, tip: r.tip, count: edits[r.key], go: () => go({ page: 'review', scope: 'library' }) })),
    ...CHECK.map((c) => ({ key: c.key, label: c.label, text: c.name, tip: c.tip, count: c.of(brief).count, go: () => showKnowledgeList({ check: c.key as ConceptCheck, showEmpty: true }, { fresh: true }) })),
    unreadRow(brief.check.unreadFiles),
    sameNameRow(brief.check.sameNames),
  ]
  const stats: StatRow[] | null = brief && STATS.map((c) => ({ key: c.key, label: c.label, text: c.name, tip: c.tip, count: c.of(brief).count, go: () => showKnowledgeList({ issue: c.key as ConceptIssue, showEmpty: true }, { fresh: true }) }))

  const defs = libraryDefs('knowledge', {
    find: () => <div className="kh-find"><KnowledgeFind /></div>,
    recent: (p) => <RecentNotes brief={brief} opened={opened} period={p.period} amount={p.amount} view={p.view} onChanged={onChanged} onSaved={onSaved} onDrafted={load} />,
    check: () => <StatWidget ui="점검" rowUi="점검 줄" turn rows={check} title={t('점검', 'Check')} empty={t('지금 확인 항목이 없습니다.', 'Nothing to review right now.')}
      tip={t('연구가 쓰는 노트(프로젝트 노트 · 원고가 링크한 개념노트와 그 노트가 링크한 전제 한 단계)와 에이전트가 쓴 초안 가운데 사용자가 볼 것', 'What you need to look at among notes used by research (concept notes linked from project notes or manuscripts, plus the prerequisites they link one step further) and agent drafts')}
      note={brief ? t(`연구가 쓰는 노트 ${brief.check.used}`, `Notes used by research ${brief.check.used}`) : undefined} />,
    stats: () => <StatWidget ui="통계" rowUi="통계 줄" rows={stats} title={t('통계', 'Stats')} note={brief ? t(`노트 ${brief.total}`, `Notes ${brief.total}`) : undefined} />,
    subjects: () => <SubjectsWidget info={info} />,
    map: () => <MapWidget info={info} />,
  })

  return (
    <main className="kn-page kh-page" data-ui="지식 첫 화면">
      <div className={`kh-layout${rightOpen ? '' : ' no-right'}`}>
        <div className="scroll kh-main">
          {error && <div className="banner danger">{t(`첫 화면 숫자를 읽지 못했습니다: ${error}`, `Could not read the counts for this page: ${error}`)}</div>}
          <WidgetGrid defs={defs} layout={layout} onLayout={onLayout} ui="지식 첫 화면 위젯" />
        </div>
        {/* 오른쪽 사이드바: 제목줄 단추 · ⌥⌘\로 여닫는다 (시안 10/6) */}
        {rightOpen && <InfoOrAgent ui="라이브러리 정보" onSaved={onSaved}>
          <KnowledgeStorage info={info} total={brief?.total} />
        </InfoOrAgent>}
      </div>
    </main>
  )
}

/** 최근 노트 위젯: 연 것 · 고친 것을 합쳐 최근 것부터. 카드(문서 카드, 맨 앞 만들기 카드) 또는 목록, 기간 · 보이는 양은 위젯 고르기 */
function RecentNotes({ brief, opened, period, amount, view, onChanged, onSaved, onDrafted }: {
  brief: ConceptBrief | null; opened: ConceptRow[]; period: WidgetPeriod; amount: WidgetAmount; view: WidgetView; onChanged(): void; onSaved(msg: string): void; onDrafted(): void
}) {
  const all = brief ? mergeRecent(brief.recent, opened, readOpened(), amount === 'fit' ? RECENT : amount) : []
  const recent = all.filter((r) => inPeriod(r.at, period))
  const fit = useFit(recent.length, `${view}|${recent.map((r) => r.id).join(' ')}`, 1)
  const when = (r: (typeof recent)[number]) => t(`${r.at ? `${dayOf(r.at)} ` : ''}${r.kind === 'opened' ? '열었음' : '고침'}`, `${r.kind === 'opened' ? 'Opened' : 'Edited'}${r.at ? ` ${dayOf(r.at).toLowerCase()}` : ''}`)
  return (
    <section className="kh-sec" data-ui="최근 노트">
      <h2 className="kh-h"><TextButton inherit className="lh-h-link" onClick={() => showKnowledgeList({}, { recent: true })}>{t('최근 노트', 'Recent notes')}</TextButton>{periodNote(period) && <span className="kh-h-n">{periodNote(period)}</span>}<span className="sp" />{fit.toggle}</h2>
      {/* 최근 노트는 문서 카드 (11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A): 위 원문 앞부분을 옅게, 아래 제목 · 분류 · 시각 */}
      {view === 'cards' ? (
        <div ref={fit.ref} className={`doc-cards kh-cards ${fit.cls}`}>
          <MakeConcept look="card" onChanged={onChanged} onSaved={onSaved} onDrafted={onDrafted} />
          {recent.slice(0, fit.n).map((r) => (
            <DocCard key={r.id} ui="최근 노트 줄" item={r.title} onOpen={() => openConcept(r.id)}
              preview={{ key: `concept:${r.id}:${r.at ?? 0}`, load: () => conceptsApi.read(r.id).then((d) => d.body) }}
              title={r.title} titleTip={r.title} metaTip={r.subject || undefined}
              meta={<>{r.subject && <span className="kcard-fill">{lastSubject(r.subject)}</span>}<span>{when(r)}</span></>} />
          ))}
        </div>
      ) : (
        <div ref={fit.ref} className={`kh-rows ${fit.cls}`}>
          <MakeConcept onChanged={onChanged} onSaved={onSaved} onDrafted={onDrafted} />
          {recent.slice(0, fit.n).map((r) => (
            <button key={r.id} className="kh-row" data-ui="최근 노트 줄" data-ui-item={r.title} title={r.subject || r.title} onClick={() => openConcept(r.id)}>
              <span className="kh-title">{r.title}</span><span className="kh-subject">{r.subject && lastSubject(r.subject)}</span><span className="kh-subject">{when(r)}</span>
            </button>
          ))}
        </div>
      )}
      {brief && recent.length === 0 && <Empty className="kh-empty">{all.length
        ? t('이 기간에 연 노트 · 고친 노트가 없습니다.', 'No notes opened or edited in this period.')
        : t('아직 개념노트가 없습니다. 위 "개념노트 만들기"로 더합니다.', 'No concept notes yet. Add one with "New concept note" above.')}</Empty>}
    </section>
  )
}

/** 분류 위젯 (더할 수 있음, 12/6): 맨 위 분류와 그 노트 수. 누르면 그 분류로 거른 목록 */
function SubjectsWidget({ info }: { info: LibraryInfo }) {
  const [subjects, setSubjects] = useState<SubjectCount[] | null>(null)
  useEffect(() => { let live = true; conceptsApi.subjects({}).then((s) => { if (live) setSubjects(s) }).catch(() => { if (live) setSubjects([]) }); return () => { live = false } }, [info])
  const roots = subjects ? subjectTree(subjects).filter((s) => s.path).sort((a, b) => b.count - a.count) : null
  return <ListWidget ui="분류" rowUi="분류 줄" allUi="분류 모두 보기" title={t('분류', 'Subjects')} note={roots ? String(roots.length) : undefined} onAll={() => showKnowledgeList()}
    empty={t('분류가 없습니다.', 'No subjects yet.')}
    rows={roots && roots.map((s) => ({ key: s.path, title: s.name, item: s.name, end: s.count, tip: s.path, go: () => showKnowledgeList({ subjectPrefix: s.path }, { fresh: true }) }))} />
}

/** 지도 미리 보기 위젯 (더할 수 있음, 12/6): 링크가 많은 개념노트(전제 + 이어지는 개념). 누르면 지도에서 그 노트에 초점 */
function MapWidget({ info }: { info: LibraryInfo }) {
  const { data } = useKnowledge(info)
  const topics = data?.topics.filter((k) => k.concept) ?? null
  const links = topics?.reduce((n, k) => n + k.links.length, 0) ?? 0
  const top = topics && [...topics].sort((a, b) => b.links.length + b.linkedBy.length - (a.links.length + a.linkedBy.length)).filter((k) => k.links.length + k.linkedBy.length > 0)
  return <ListWidget ui="지도 미리 보기" rowUi="지도 미리 보기 줄" allUi="지도 열기" title={t('지도', 'Map')} onAll={() => go({ page: 'kmap' })}
    note={topics ? t(`노트 ${topics.length} · 링크 ${links}`, `Notes ${topics.length} · Links ${links}`) : undefined}
    empty={t('링크로 이어진 노트가 없습니다.', 'No linked notes yet.')}
    rows={top && top.map((k) => ({ key: k.key, title: k.title, item: k.title, sub: k.subject ? lastSubject(k.subject) : undefined, end: k.links.length + k.linkedBy.length,
      tip: t(`전제 ${k.links.length} · 이어지는 개념 ${k.linkedBy.length}`, `Prerequisites ${k.links.length} · Leads to ${k.linkedBy.length}`), go: () => go({ page: 'kmap', topic: k.key }) }))} />
}

/** 최근 노트: 크기에 맞춤이면 그 전 화면처럼 8장까지, 보이는 양을 고르면 그만큼 (서버에서 넉넉히 받는다) */
const RECENT = 8
const RECENT_MAX = 12
type BriefRow = { key: string; /** data-ui-item (한국어 그대로) */ label: string; name: string; tip: string; of(b: ConceptBrief): IdCount }

/** 점검 (사용자 차례). 0인 줄은 숨긴다 */
const CHECK: BriefRow[] = [
  { key: 'unchecked', label: '확인 전', name: t('확인 전', 'Not reviewed'), tip: t('연구가 쓰는 노트 가운데 아직 "확인함"을 누르지 않은 노트', 'Notes used by research that have not been marked "Reviewed" yet'), of: (b) => b.check.unchecked },
  { key: 'changedAfterCheck', label: '확인 뒤 바뀜', name: t('확인 뒤 바뀜', 'Changed after review'), tip: t('연구가 쓰는 노트 가운데 확인한 뒤 본문이 바뀐 노트. 다시 읽고 "확인함"', 'Notes used by research whose text changed after review. Read again and mark "Reviewed"'), of: (b) => b.check.changedAfterCheck },
  { key: 'draftsToReview', label: '초안 검토', name: t('초안 검토', 'Drafts to review'), tip: t('에이전트가 초안을 다 쓴 개념노트. 읽고 맞으면 "확인함"', 'Concept notes an agent finished drafting. Read and mark "Reviewed" if correct'), of: (b) => b.check.draftsToReview },
]
/** 점검: 이름 규칙에 맞지 않아 색인이 읽지 않은 개념노트 파일 (명세 54 · B). 노트가 아니라 목록 화면이 없으니 그 자리에서 펼친다 */
function unreadRow(files: string[]): StatRow {
  return {
    key: 'unreadFiles', label: '읽지 않은 파일', text: t('읽지 않은 파일', 'Unread files'), count: files.length, go: () => {},
    tip: t('concepts/ 안의 .md 가운데 파일 이름이 규칙에 맞지 않아 개념노트로 읽지 않은 파일', 'Files in concepts/ whose names do not follow the rule, so they are not read as concept notes'),
    detail: <>
      {files.map((f) => <code key={f}>concepts/{f}</code>)}
      <p>{t('개념노트 파일 이름은 영문 · 숫자로 시작하고 영문 · 숫자 · . _ - 만 씁니다.', 'A concept note file name starts with a letter or digit and uses only letters, digits, ".", "_" and "-".')}</p>
    </>,
  }
}

/**
 * 점검: 같은 이름 (명세 83). 둘 이상의 노트가 같은 이름(제목 · 다른 이름 · 파일 이름)을 쓰면 [[그 이름]]은 그 가운데 한 노트만 연다.
 * 고르는 차례는 바꾸지 않고, 어느 노트가 열리는지 알린다. 노트 이름을 누르면 그 노트로
 */
const HOW: Record<ConceptSameName['notes'][number]['how'], string> = { title: t('제목', 'title'), alias: t('다른 이름', 'alias'), id: t('파일 이름', 'file name') }
function sameNameRow(groups: ConceptSameName[]): StatRow {
  return {
    key: 'sameNames', label: '같은 이름', text: t('같은 이름', 'Same name'), count: groups.length, go: () => {},
    tip: t('둘 이상의 노트가 같은 이름을 씁니다. [[그 이름]]은 그 가운데 한 노트만 엽니다', 'Two or more notes use the same name. [[That name]] opens only one of them'),
    detail: <>
      {groups.map((g) => <div key={g.name} className="kh-same" data-ui="같은 이름 묶음" data-ui-item={g.name}>
        「{g.name}」 — {g.notes.map((n, i) => <span key={n.id}>{i > 0 && ' · '}<TextButton sm data-ui="같은 이름 노트" onClick={() => go({ page: 'library', topic: n.id })}>{n.title}</TextButton>
          {' '}({HOW[n.how]}{n.opens ? t(', 링크가 여는 노트', ', the link opens this') : ''})</span>)}
      </div>)}
      <p>{t('[[이름]]은 제목 → 다른 이름 → 파일 이름 차례로 맞는 노트 하나를 엽니다. 다른 노트를 열려면 그 노트의 다른 이름을 바꾸거나 링크를 그 노트의 제목으로 고칩니다.', '[[name]] opens one matching note, by title, then alias, then file name. To open another note, change its alias or point the link to its title.')}</p>
    </>,
  }
}

/** 점검의 에이전트 고침 줄 (10/8): 고침 검토 화면(#/review?scope=library)을 연다 */
const EDIT_ROWS: { key: 'reviews' | 'attempts'; label: string; name: string; tip: string }[] = [
  { key: 'reviews', label: '고침 검토', name: t('수정 검토', 'Edits to review'), tip: t('에이전트가 고친 개념노트와 내 문단에 대한 제안. 변경사항마다 승인 · 되돌리기 · 수정, 제안은 승인 · 거절', 'Concept notes an agent edited and suggestions on your paragraphs. Approve, revert or edit each change; approve or reject each suggestion') },
  { key: 'attempts', label: '고치기 요청', name: t('수정 요청', 'Edit requests'), tip: t('확인한 개념노트를 에이전트가 고치려 함. 그 대화에서 허락하면 에이전트가 고칩니다', 'An agent wants to edit a reviewed concept note. It edits once you agree in that conversation') },
]
/** 통계 (이상 종류, 에이전트가 공유 라이브러리 README 규칙대로 채운다) */
const STATS: BriefRow[] = [
  { key: 'empty', label: '비어 있음', name: t('비어 있음', 'Empty'), tip: t('머리말 · 제목 줄을 뺀 글이 40자 미만인 노트', 'Notes with under 40 characters besides the front matter and title'), of: (b) => b.stats.empty },
  { key: 'emptySection', label: '빈 절', name: t('빈 절', 'Empty section'), tip: t('제목 아래가 비어 있는 절이 있는 노트', 'Notes with a section that has nothing under its heading'), of: (b) => b.stats.emptySection },
  { key: 'todo', label: 'TODO', name: t('TODO', 'TODO'), tip: t('TODO · TBD · FIXME · 작성 중 표시나 체크하지 않은 할 일 상자(- [ ])가 본문에 남은 노트', 'Notes with TODO, TBD, FIXME, a work-in-progress mark or an unchecked box (- [ ]) left in the text'), of: (b) => b.stats.todo },
  { key: 'brokenLink', label: '끊긴 링크', name: t('끊긴 링크', 'Broken link'), tip: t('[[이름]]이 어느 노트의 이름 · 다른 이름과도 맞지 않는 노트', 'Notes with a [[name]] that matches no note\'s name or alias'), of: (b) => b.stats.brokenLink },
  { key: 'noSource', label: '출처 없음', name: t('출처 없음', 'No source'), tip: t('본문 인용 [@키]도 머리말 sources:도 없는 노트 (빈 노트는 빼고)', 'Notes with neither a [@key] citation nor sources: in the front matter (empty notes excluded)'), of: (b) => b.stats.noSource },
  { key: 'unknownCite', label: 'bib에 없는 키', name: t('bib에 없는 키', 'Key not in bib'), tip: t('머리말 sources: 또는 본문 [@키]의 키가 references.bib에 없는 노트', 'Notes whose sources: or [@key] cites a key that is not in references.bib'), of: (b) => b.stats.unknownCite },
]
function openConcept(id: string) {
  pushRecent(id)
  go({ page: 'library', topic: id })
}

/**
 * "＋ 개념노트 만들기" (첫 화면 최근 노트의 맨 앞 점선 카드 · 지식 목록의 맨 위 줄): 팝업 메뉴 직접 쓰기 / 에이전트에게 초안 맡기기.
 * 맡기기는 모르는 말 · 막힌 점 한 줄을 공부할 것(to-learn.yaml)에 남기고 맥의 Claude에게 초안을 부탁한다(기존 learn API).
 */
export function MakeConcept({ look = 'row', onChanged, onSaved, onDrafted }: { look?: 'row' | 'card'; onChanged(): void; onSaved(msg: string): void; onDrafted(): void }) {
  const [open, setOpen] = useState<null | 'menu' | 'agent'>(null)
  const [term, setTerm] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const at = usePlace(anchor, pop, open !== null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!pop.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setOpen(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const write = async () => {
    setOpen(null)
    const title = await askText({ title: t('새 개념노트', 'New concept note'), label: t('제목', 'Title'), placeholder: t('예: Euler characteristic', 'e.g. Euler characteristic'), hint: t('교과서 수준으로, 어느 연구에서나 같은 내용만 적습니다.', 'Write at textbook level: only what is the same in every project.'), ok: t('만들기', 'Create') })
    if (!title?.trim()) return
    try {
      const { id } = await api.createConcept({ title: title.trim() })
      onChanged()
      openConcept(id)
    } catch (e) { onSaved((e as Error).message) }
  }
  const delegate = async () => {
    const word = term.trim()
    if (!word || busy) return
    setBusy(true)
    try {
      const { item } = await learnApi.add({ term: word, ...(note.trim() && { note: note.trim() }) })
      setOpen(null); setTerm(''); setNote('')
      onSaved(t(`${HERE.ko}의 Claude가 "${item.term}" 초안을 씁니다. 다 쓰면 점검 "초안 검토"에 올라옵니다`, `Claude on ${HERE.en} is drafting "${item.term}". When done, it appears under Check › Drafts to review`))
      // 초안은 몇 분 걸린다: 기다리는 동안 화면을 떠나도 된다
      learnApi.draft(item.id).then((r) => {
        onChanged(); onDrafted()
        onSaved(r.existed ? t(`"${item.term}"${josa(item.term, '은')} 이미 있는 개념노트에 이었습니다`, `"${item.term}" was linked to an existing concept note`) : t(`"${item.term}" 초안을 썼습니다 — 점검 › 초안 검토`, `Drafted "${item.term}": Check › Drafts to review`))
      }).catch((e: Error) => onSaved(t(`초안을 쓰지 못했습니다: ${e.message}`, `Could not write the draft: ${e.message}`)))
    } catch (e) { onSaved((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <AddRow ref={anchor} card={look === 'card'} className="make-concept" ui="개념노트 만들기" aria-haspopup="menu" aria-expanded={!!open} onClick={() => setOpen((v) => (v ? null : 'menu'))}
        label={t('개념노트 만들기', 'New concept note')} />
      {open && createPortal(
        <div ref={pop} className={`menu kh-pop${open === 'agent' ? ' form' : ''}`} role={open === 'menu' ? 'menu' : 'dialog'} data-ui="개념노트 만들기 메뉴"
          style={at ? { top: at.top, left: at.left } : { visibility: 'hidden' }}>
          {open === 'menu' ? <>
            <button role="menuitem" data-ui="직접 쓰기" onClick={() => void write()}>{Icon.plus}<span>{t('직접 쓰기', 'Write it yourself')}</span></button>
            <button role="menuitem" data-ui="에이전트에게 초안 맡기기" onClick={() => setOpen('agent')}>{Icon.spark}<span>{t('에이전트에게 초안 맡기기', 'Delegate a draft to an agent')}<span className="kh-hint">{t(' · 모르는 말 적기', ' · enter an unfamiliar term')}</span></span></button>
          </> : <>
            <b className="kh-pop-title">{t('에이전트에게 초안 맡기기', 'Delegate a draft to an agent')}</b>
            <input autoFocus className="kh-input" value={term} placeholder={t('모르는 말 (예: Euler characteristic)', 'Unfamiliar term (e.g. Euler characteristic)')} aria-label={t('모르는 말', 'Unfamiliar term')}
              onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void delegate() } }} />
            <input className="kh-input" value={note} placeholder={t('막힌 점 (적지 않아도 됩니다)', 'Where you got stuck (optional)')} aria-label={t('막힌 점', 'Where you got stuck')}
              onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void delegate() } }} />
            <div className="kh-pop-actions">
              <Button onClick={() => setOpen(null)}>{t('취소', 'Cancel')}</Button>
              <Button primary disabled={busy || !term.trim()} onClick={() => void delegate()}>{busy ? t('맡기는 중…', 'Delegating…') : t('맡기기', 'Delegate')}</Button>
            </div>
          </>}
        </div>, document.body)}
    </>
  )
}

/** 단추 아래 왼쪽에 맞춰 놓고, 창 끝에 닿으면 위로 · 왼쪽으로 (디자인 시스템 6절 "팝업") */
export function usePlace(anchor: React.RefObject<HTMLElement | null>, pop: React.RefObject<HTMLElement | null>, open: boolean) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  useLayoutEffect(() => {
    if (!open) { setAt(null); return }
    const place = () => {
      const b = anchor.current?.getBoundingClientRect()
      const w = pop.current?.offsetWidth ?? 0
      const h = pop.current?.offsetHeight ?? 0
      if (!b) return
      const gap = 8
      const left = Math.max(gap, Math.min(b.left, window.innerWidth - w - gap))
      const below = b.bottom + 4
      setAt({ top: below + h > window.innerHeight - gap ? Math.max(gap, b.top - 4 - h) : below, left })
    }
    place()
    const ro = new ResizeObserver(place)
    if (pop.current) ro.observe(pop.current)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { ro.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, anchor, pop])
  return at
}

/** 지식의 저장 위치: Git에 개념노트, iCloud에 아직 옮기지 않은 Obsidian Study 노트 */
export function KnowledgeStorage({ info, total }: { info: LibraryInfo; total?: number }) {
  const { data } = useKnowledge(info)
  const studyOnly = data ? conceptCounts(data.topics).studyOnly : undefined
  return (
    <LibraryStorage info={info} section="knowledge" git={total !== undefined ? t(`개념노트 ${total}`, `Concept notes ${total}`) : undefined}
      icloud={data?.study
        ? <><StoreLine>{t('Obsidian Study · 옮기기 전 노트', 'Obsidian Study · notes not yet moved')}</StoreLine>{studyOnly !== undefined && <StoreLine caution={studyOnly > 0}>{t(`옮기지 않은 노트 ${studyOnly}`, `Notes not moved ${studyOnly}`)}</StoreLine>}</>
        : <StoreLine idle>{t('쓰지 않음', 'Not used')}</StoreLine>}
      drive={<StoreLine idle>{t('쓰지 않음', 'Not used')}</StoreLine>} />
  )
}
