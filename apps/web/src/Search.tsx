import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { conceptsApi, searchApi, type ConceptRow, type LibraryPaperHit, type RecordHit, type SearchItem, type TextHit } from './api'
import { shortAuthors } from './paperPick'
import { PaperTitle } from './PaperTitle'
import { GLOBAL_PAGES } from './globalPages'
import { Icon } from './icons'
import { NOTE_KIND_LABEL } from './NewNote'
import { go, type Route } from './router'
import { rank } from './searchMatch'
import { resultsForQuery, type QueryResults } from './queryResults'
import { josa, t } from './i18n'
import { useAbout } from './aboutLazy'
import { useAdmin } from './admin'
import { useMultiDevice } from './multiDevice'
import { usePhoneBack } from './phoneBack'
import { settingsScreens } from './settingsSearch'
import { openRecord } from './openRecord'
import { hitText, hitWord, namedBy, openConceptHit, openTextHit } from './openTextHit'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { Empty } from './parts/Empty'
import { TextButton } from './parts/Button'
import { PickChip } from './parts/PickChip'
import { restoreFocus } from './parts/dialogFocus'

/** 결과 한 줄. 누르면 to로 가거나 run을 한다 (기록은 그 자리를 열고 그 기록을 보인다) */
interface Hit { key: string; title: string; kind: string; where?: string; /** 자리 뒤의 줄 번호: 자리가 길어 잘려도 늘 보인다 */ line?: string; icon: ReactNode; to?: Route; run?(): void; record?: boolean; /** 논문 제목: $…$를 수식으로 그린다 */ paper?: boolean }

const KIND_LABEL: Record<SearchItem['kind'], string> = {
  project: t('프로젝트', 'Project'), card: t('주제', 'Topic'), note: t('노트', 'Note'), part: t('장', 'Chapter'), statement: t('진술', 'Statement'), paper: t('문헌노트', 'Literature note'), concept: t('개념노트', 'Concept note'), person: t('사람', 'Person'),
}
const KIND_ICON: Record<SearchItem['kind'], ReactNode> = {
  project: Icon.research, card: Icon.card, note: Icon.block, part: Icon.block, statement: Icon.statement, paper: Icon.paper, concept: Icon.concept, person: Icon.network,
}
/** 묶음 순서 */
const GROUPS = ['화면', '프로젝트', '주제', '노트', '본문', '기록', '개념노트', '논문', '사람', '소개'] as const
type Group = (typeof GROUPS)[number]
/** 묶음의 화면 이름 (Group은 내부 키) */
const GROUP_NAME: Record<Group, string> = {
  화면: t('화면', 'Screens'), 프로젝트: t('프로젝트', 'Projects'), 주제: t('주제', 'Topics'), 노트: t('노트', 'Notes'), 본문: t('본문', 'Text'), 기록: t('기록', 'Records'), 개념노트: t('개념노트', 'Concept notes'), 논문: t('논문', 'Papers'), 사람: t('사람', 'People'), 소개: t('소개', 'About'),
}
const SCREEN = t('화면', 'Screen'), PAPER = t('논문', 'Paper')
/** 묶음과 같은 종류면 줄에 종류를 적지 않는다 */
const GROUP_KIND: Record<Group, string> = {
  화면: SCREEN, 프로젝트: KIND_LABEL.project, 주제: KIND_LABEL.card, 노트: KIND_LABEL.note, 본문: '', 기록: t('기록', 'Record'), 개념노트: KIND_LABEL.concept, 논문: PAPER, 사람: KIND_LABEL.person, 소개: t('소개', 'About'),
}
const GROUP_OF: Record<SearchItem['kind'], Group> = {
  project: '프로젝트', card: '주제', note: '노트', part: '노트', statement: '노트', concept: '개념노트', paper: '논문', person: '사람',
}
const RECORDS_FIRST = 6, RECORDS_MORE = 30
/** 본문 찾기에서 보일 줄 수 (더 맞으면 수만 알리고, 찾는 말을 더 적어 좁힌다) */
const TEXT_SHOWN = 8
/** 기록 종류의 기호 (기록 카드와 같다) */
const RECORD_ICON: Record<string, ReactNode> = { 메모: Icon.memo, 코멘트: Icon.memo, '할 일': Icon.todo, 질문: Icon.ask, 지시: Icon.send }

const recordHit = (r: RecordHit): Hit => ({ record: true,
  key: `record:${r.rid}:${r.target}:${r.id}`, title: r.text || t('(빈 기록)', '(empty record)'), icon: RECORD_ICON[r.kind] ?? Icon.comment,
  kind: r.archived ? t(`${kindLabel(r.kind)} · 보관`, `${kindLabel(r.kind)} · Archived`) : kindLabel(r.kind),
  where: [r.rid === LIBRARY_RID ? t('지식', 'Knowledge') : r.project, r.target === 'project' ? undefined : recordTitleLabel(r.place)].filter(Boolean).join(' › ') || undefined,
  run: () => openRecord(r),
})
/** 본문 한 줄 (명세 87 PR 3): 맞은 줄을 제목으로, 프로젝트 › 노트 · 줄 번호를 자리로. 누르면 그 노트의 그 줄로 */
const textHit = (h: TextHit, term: string): Hit => ({ record: true,
  key: `text:${h.rid}:${h.file}:${h.line}`, title: /\.md$/i.test(h.file) ? hitText(h.text) || h.text : h.text, icon: h.kind === 'log' ? Icon.memo : Icon.block,
  kind: h.kind === 'log' ? t('일지', 'Journal') : NOTE_KIND_LABEL[h.kind],
  where: `${h.project} › ${h.name}`, line: t(`${h.line}줄`, `line ${h.line}`),
  run: () => openTextHit(h, hitWord(term, h.text)),
})

/** 보일 논문 수 (더 맞으면 수만 알린다) */
const PAPERS_SHOWN = 5
/** 논문 한 줄: 논문 라이브러리의 그 논문을 연다. references.bib에 없고 문헌노트만 있으면 종류를 적고 그 노트를 연다 (노트 화면은 프로젝트 안에서 열린다) */
const paperHit = (p: LibraryPaperHit, libRid: string | null): Hit | null => {
  if (p.noteOnly && !libRid) return null
  return { paper: true,
    key: `paper:${p.id}`, title: p.title, kind: p.noteOnly ? KIND_LABEL.paper : PAPER, icon: KIND_ICON.paper,
    where: [shortAuthors(p.authors), p.year, p.eprint && `arXiv ${p.eprint}`].filter(Boolean).join(' · ') || undefined,
    to: p.noteOnly ? { page: 'paper', rid: libRid!, id: p.id } : { page: 'shelf', open: p.id },
  }
}

/** 개념노트 한 줄. 이름이 아니라 본문에서 맞았으면(line) 그 줄을 보이고, 누르면 그 줄로 간다 */
type ConceptFound = ConceptRow & { line?: { line: number; text: string } }
const conceptHit = (c: ConceptFound, term: string): Hit => ({
  key: `md:${c.id}`, title: c.title, kind: KIND_LABEL.concept, where: [c.subject, c.line && hitText(c.line.text)].filter(Boolean).join(' · ') || undefined, icon: Icon.concept, to: { page: 'library', topic: c.id },
  ...(c.line && { run: () => openConceptHit(c.id, c.line!, term) }),
})

/**
 * 전역 검색 (10/4 19:33 피드백 "검색 아이콘은 상단에, 전역으로"): 제목줄의 돋보기나 "/" 키로 연다.
 * 모든 프로젝트의 카드·노트·장·보조 노트·진술 이름, 개념노트(이름·다른 이름·본문), 라이브러리의 논문과 문헌노트, 사람, 앱 화면을 한 번에 찾는다.
 * ↑↓로 고르고 Enter로 열며 Esc로 닫는다.
 * 라이브러리 노트(문헌노트, LaTeX 개념노트)는 프로젝트 작업 화면에서 열리므로 지금 프로젝트(없으면 첫 프로젝트)에서 연다.
 */
export function SearchOverlay({ rid, onClose }: { rid: string | null; onClose(): void }) {
  const [q, setQ] = useState('')
  const [catalog, setCatalog] = useState<SearchItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  /** 공유 라이브러리가 있어 개념노트 색인을 찾을 수 있는지 (목록을 받기 전에는 모름) */
  const [library, setLibrary] = useState(false)
  const [conceptSearch, setConceptSearch] = useState<QueryResults<ConceptFound>>({ query: '', status: 'idle', items: [] })
  const concepts = resultsForQuery(conceptSearch, q.trim(), library)
  // 기록은 서버에서 찾는다 (목록에 넣으면 수천 개일 때 커진다). 보관한 기록은 「보관 포함」을 켰을 때만 (11/29)
  const [withArchive, setWithArchive] = useState(false)
  // 처음 6개, 「n개 더 보기」를 누르면 30개까지 (찾는 말을 바꾸면 다시 6개)
  const [recordLimit, setRecordLimit] = useState(RECORDS_FIRST)
  // base: 같은 말 · 같은 보관 선택 (보일 수만 다른 답은 같은 base)
  const recordBase = q.trim() ? `${withArchive ? 'a' : '-'}:${q.trim()}` : ''
  const recordKey = recordBase ? `${recordLimit}${recordBase}` : ''
  const [recordSearch, setRecordSearch] = useState<QueryResults<RecordHit> & { base: string; archived: number; total: number }>({ query: '', base: '', status: 'idle', items: [], archived: 0, total: 0 })
  // 「더 보기」를 기다리는 동안에는 같은 base의 앞 결과를 그대로 둔다 (묶음이 사라지거나 고른 줄이 움직이지 않게)
  const loadingMore = recordSearch.base === recordBase && recordSearch.status === 'ready' && recordSearch.query !== recordKey
  const records = loadingMore ? { ...recordSearch, status: 'pending' as const } : resultsForQuery(recordSearch, recordKey, true)
  const fresh = recordSearch.query === recordKey || loadingMore
  const archivedMatches = fresh ? recordSearch.archived : 0
  const moreRecords = fresh ? recordSearch.total - recordSearch.items.length : 0
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    searchApi.catalog().then((r) => { setCatalog(r.items); setLibrary(r.library) }).catch(() => { setCatalog([]); setFailed(true) })
  }, [])
  // 개념노트는 본문까지 찾는 색인에서 (잠깐 모았다가, 늦게 온 답은 버린다)
  useEffect(() => {
    const term = q.trim()
    if (!term || !library) { setConceptSearch({ query: term, status: 'idle', items: [] }); return }
    setConceptSearch({ query: term, status: 'pending', items: [] })
    let alive = true
    const timer = window.setTimeout(() => {
      Promise.all([conceptsApi.list({ q: term, limit: 6, showEmpty: true }), conceptsApi.search(term, 20).catch(() => [])]).then(([r, body]) => {
        const items = r.items.map((c): ConceptFound => ({ ...c, ...(!namedBy(c, term) && { line: body.find((b) => b.id === c.id)?.hits[0] }) }))
        if (alive) setConceptSearch({ query: term, status: 'ready', items })
      }).catch(() => { if (alive) setConceptSearch({ query: term, status: 'error', items: [] }) })
    }, 120)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [q, library])

  useEffect(() => {
    const term = q.trim()
    if (!term) { setRecordSearch({ query: '', base: '', status: 'idle', items: [], archived: 0, total: 0 }); return }
    const base = `${withArchive ? 'a' : '-'}:${term}`, key = `${recordLimit}${base}`
    let alive = true
    const timer = window.setTimeout(() => {
      searchApi.records(term, withArchive, recordLimit).then((r) => { if (alive) setRecordSearch({ query: key, base, status: 'ready', items: r.items, archived: r.archived, total: r.total }) })
        .catch(() => { if (alive) setRecordSearch({ query: key, base, status: 'error', items: [], archived: 0, total: 0 }) })
    }, 120)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [q, withArchive, recordLimit])

  // 본문은 서버에서 찾는다 (노트 · 원고 · 일지의 줄, 명세 87 PR 3). 기록처럼 잠깐 모았다가, 늦게 온 답은 버린다
  const [textSearch, setTextSearch] = useState<QueryResults<TextHit> & { total: number }>({ query: '', status: 'idle', items: [], total: 0 })
  const texts = resultsForQuery(textSearch, q.trim(), true)
  const moreTexts = textSearch.query === q.trim() ? textSearch.total - textSearch.items.length : 0
  useEffect(() => {
    const term = q.trim()
    if (!term) { setTextSearch({ query: '', status: 'idle', items: [], total: 0 }); return }
    let alive = true
    const timer = window.setTimeout(() => {
      searchApi.text(term, TEXT_SHOWN).then((r) => { if (alive) setTextSearch({ query: term, status: 'ready', items: r.items, total: r.total }) })
        .catch(() => { if (alive) setTextSearch({ query: term, status: 'error', items: [], total: 0 }) })
    }, 120)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [q])

  // 논문도 서버에서 찾는다 (목록에 넣으면 수천 편일 때 커진다). 라이브러리가 없으면 묻지 않는다
  const [paperSearch, setPaperSearch] = useState<QueryResults<LibraryPaperHit> & { total: number; error?: string }>({ query: '', status: 'idle', items: [], total: 0 })
  const papers = resultsForQuery(paperSearch, q.trim(), library)
  const paperNow = paperSearch.query === q.trim() ? paperSearch : null
  const morePapers = paperNow ? paperNow.total - paperNow.items.length : 0
  useEffect(() => {
    const term = q.trim()
    if (!term || !library) { setPaperSearch({ query: '', status: 'idle', items: [], total: 0 }); return }
    let alive = true
    const timer = window.setTimeout(() => {
      searchApi.papers(term, PAPERS_SHOWN).then((r) => { if (alive) setPaperSearch({ query: term, status: 'ready', items: r.items, total: r.total, error: r.error }) })
        .catch(() => { if (alive) setPaperSearch({ query: term, status: 'error', items: [], total: 0 }) })
    }, 120)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [q, library])

  const multi = useMultiDevice(), admin = useAdmin()
  // 소개 글은 검색을 열 때 받는다 (aboutLazy.ts)
  const about = useAbout(), aboutMissing = !about.text && !!q.trim()

  const libRid = rid ?? catalog?.find((x) => x.kind === 'project')?.rid ?? null
  const groups = useMemo(() => {
    const term = q.trim()
    const out: { group: Group; hits: Hit[] }[] = []
    const pages: Hit[] = [
      { key: 'page:home', title: t('홈', 'Home'), kind: SCREEN, icon: Icon.home, to: { page: 'home' } },
      ...GLOBAL_PAGES.map((g) => ({ key: `page:${g.page}`, title: g.name, kind: SCREEN, where: /[—:]/.test(g.tip) ? g.tip.replace(/^[^—:]*[—:]\s*/, '') : undefined, icon: g.icon, to: { page: g.page } as Route })),
    ]
    const items = catalog ?? []
    const toHit = (x: SearchItem): Hit | null => {
      const base = { key: `${x.kind}:${x.rid ?? ''}:${x.id}`, title: x.title, icon: KIND_ICON[x.kind], where: x.within && x.within !== x.title ? `${x.project} › ${x.within}` : x.project }
      const kind = x.kind === 'note' && x.noteKind ? NOTE_KIND_LABEL[x.noteKind] : KIND_LABEL[x.kind]
      switch (x.kind) {
        case 'project': return { ...base, kind, where: undefined, to: { page: 'overview', rid: x.id } }
        case 'card': return { ...base, kind, to: { page: 'topic', rid: x.rid!, tid: x.id } }
        case 'note': case 'part': return { ...base, kind, to: { page: 'part', rid: x.rid!, file: x.file! } }
        case 'statement': return { ...base, kind, to: { page: 'statement', rid: x.rid!, sid: x.id } }
        case 'paper': case 'concept': return libRid ? { ...base, kind, to: { page: x.kind, rid: libRid, id: x.id } } : null
        case 'person': return { ...base, kind, to: { page: 'network', person: x.id } }
      }
    }
    // 프로젝트 이름은 찾는 글에 넣지 않는다 (넣으면 프로젝트 이름과 맞는 말에 그 프로젝트의 노트가 모두 걸린다)
    const text = (x: SearchItem): [string, string] => [x.title, x.also ?? '']
    const add = (group: Group, hits: Hit[]) => { if (hits.length) out.push({ group, hits }) }
    if (!term) {
      add('화면', pages)
      add('프로젝트', items.filter((x) => x.kind === 'project').map(toHit).filter((h): h is Hit => !!h))
      return out
    }
    // 설정의 쪽은 적기 시작하면 찾는다 (빈 창의 목록은 레일의 화면만)
    const settings = settingsScreens(multi, admin).map((x): Hit => ({ ...x, kind: SCREEN, icon: Icon.settings }))
    add('화면', rank([...pages, ...settings], term, (p) => [p.title, p.where], 6))
    for (const group of GROUPS.slice(1)) {
      if (group === '소개') {
        // 소개 글 (10/30 16:51): 글이 찾는 말로 시작하는 줄(용어 정의)이 앞에
        if (about.text) add(group, about.text.definitionsFirst(rank(about.text.aboutIndex(), term, (a) => [a.text], 200), term).slice(0, 5).map((a): Hit => ({ key: a.key, title: a.text.length > 90 ? `${a.text.slice(0, 90)}…` : a.text, kind: t('소개', 'About'), where: a.where, icon: Icon.info, to: a.to })))
        continue
      }
      if (group === '기록') { add(group, records.items.map(recordHit)); continue }
      if (group === '본문') { add(group, texts.items.map((h) => textHit(h, term))); continue }
      if (group === '논문') { add(group, papers.items.map((p) => paperHit(p, libRid)).filter((h): h is Hit => !!h)); continue }
      const of = items.filter((x) => GROUP_OF[x.kind] === group)
      const hits = rank(of, term, text, group === '노트' ? 8 : 5).map(toHit).filter((h): h is Hit => !!h)
      if (group === '개념노트') {
        hits.unshift(...concepts.items.map((c) => conceptHit(c, term)))
        hits.splice(6)
      }
      add(group, hits)
    }
    return out
  }, [q, catalog, concepts.items, records.items, texts.items, papers.items, libRid, multi, admin, about.text])

  const flat = groups.flatMap((g) => g.hits)
  const sel = Math.min(active, Math.max(0, flat.length - 1))
  useEffect(() => { listRef.current?.querySelector('.sr-row.on')?.scrollIntoView({ block: 'nearest' }) }, [sel])

  // Esc는 창 어디에서나(결과 · 「보관 포함」에 초점이 있어도) 닫고, 고르지 않고 닫으면 연 곳으로 초점을 돌린다 (12/22)
  const [opener] = useState(() => document.activeElement)
  const chosen = useRef(false)
  useEffect(() => { inputRef.current?.focus(); return () => { if (!chosen.current) restoreFocus(opener)() } }, [opener])
  usePhoneBack(onClose)
  const escape = (e: React.KeyboardEvent) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); onClose() } }

  const open = (h: Hit) => { chosen.current = true; onClose(); if (h.run) h.run(); else if (h.to) go(h.to) }
  const key = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((sel + 1) % Math.max(1, flat.length)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((sel - 1 + flat.length) % Math.max(1, flat.length)) }
    else if (e.key === 'Enter') { e.preventDefault(); const h = flat[sel]; if (h) open(h) }
  }

  let n = -1
  return (
    <div className="overlay sr-overlay" onKeyDown={escape} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog sr-box" role="dialog" aria-label={t('검색', 'Search')} data-ui="검색 창">
        <div className="sr-input">
          <label className="sr-field">
            {Icon.search}
            <input ref={inputRef} autoFocus value={q} placeholder={t('모든 프로젝트의 주제·노트·본문·기록·개념노트·논문·사람·화면과 소개 찾기', 'Search topics, notes, text, records, concept notes, papers, people, screens and About in all projects')} aria-label={t('찾을 말', 'Search term')}
              role="combobox" aria-expanded aria-controls="sr-list" aria-activedescendant={flat[sel] ? `sr-${sel}` : undefined}
              onChange={(e) => { setQ(e.target.value); setActive(0); setRecordLimit(RECORDS_FIRST) }} onKeyDown={key} />
          </label>
          {/* 고르기 알약: 보관으로 옮긴 기록도 찾는다. 끈 채로 보관에서 맞은 것이 있으면 툴팁이 수를 알린다 */}
          <PickChip className="sr-archive tip-end" on={withArchive} data-ui="보관 포함"
            data-tip={!withArchive && archivedMatches > 0 ? t(`보관한 기록에서 ${archivedMatches}개가 더 맞습니다`, `${archivedMatches} more match in archived records`) : t('보관으로 옮긴 기록도 찾기', 'Also search archived records')}
            onClick={() => { setWithArchive(!withArchive); setActive(0); inputRef.current?.focus() }}>{t('보관 포함', 'Include archived')}</PickChip>
        </div>
        <div className="sr-list" id="sr-list" role="listbox" ref={listRef}>
          {catalog === null ? <Empty className="sr-empty">{t('불러오는 중…', 'Loading…')}</Empty>
            : !flat.length && concepts.status !== 'pending' && concepts.status !== 'error' && records.status !== 'pending' && texts.status !== 'pending' && papers.status !== 'pending' && !aboutMissing ? <Empty className="sr-empty">{q.trim() ? t(`"${q.trim()}"${josa(q, '과')} 맞는 것이 없습니다`, `Nothing matches "${q.trim()}"`) : t('찾을 말을 적으세요', 'Type something to search')}</Empty>
            : groups.map((g) => (
              <div key={g.group} className="sr-group">
                <div className="sr-head">{GROUP_NAME[g.group]}
                  {/* 기록은 보일 수만 받는다: 더 맞은 것이 있으면 수와 「더 보기」(한 번, 30개까지). 그 뒤로는 찾는 말을 더 적는다 */}
                  {g.group === '기록' && moreRecords > 0 && (recordLimit === RECORDS_FIRST
                    ? <TextButton sm muted type="button" className="sr-more" data-ui="기록 더 보기" onClick={() => { setRecordLimit(RECORDS_MORE); inputRef.current?.focus() }}>{t(`${moreRecords}개 더 보기`, `Show ${moreRecords} more`)}</TextButton>
                    : <span className="sr-more" data-tip={t('찾을 말을 더 적으면 좁혀집니다', 'Type more words to narrow it down')}>{t(`${moreRecords}개 더`, `${moreRecords} more`)}</span>)}
                  {g.group === '본문' && moreTexts > 0 && <span className="sr-more" data-tip={t('찾을 말을 더 적으면 좁혀집니다', 'Type more words to narrow it down')}>{t(`${moreTexts}개 더`, `${moreTexts} more`)}</span>}
                  {g.group === '논문' && morePapers > 0 && <span className="sr-more" data-tip={t('찾을 말을 더 적으면 좁혀집니다', 'Type more words to narrow it down')}>{t(`${morePapers}개 더`, `${morePapers} more`)}</span>}
                </div>
                {g.hits.map((h) => {
                  const i = ++n
                  return (
                    <button key={h.key} id={`sr-${i}`} role="option" aria-selected={i === sel} className={`sr-row${h.record ? ' record' : ''}${i === sel ? ' on' : ''}`}
                      onMouseMove={() => { if (i !== sel) setActive(i) }} onClick={() => open(h)}>
                      <span className="sr-icon" aria-hidden>{h.icon}</span>
                      <span className="sr-title">{h.paper ? <PaperTitle title={h.title} /> : h.title}</span>
                      {h.where && <span className="sr-where">{h.where}</span>}
                      {h.line && <span className="sr-kind">{h.line}</span>}
                      {h.kind !== GROUP_KIND[g.group] && <span className="sr-kind">{h.kind}</span>}
                    </button>
                  )
                })}
              </div>
            ))}
          {texts.status === 'error' && <Empty className="sr-empty">{t('본문을 찾지 못했습니다. 찾을 말을 다시 적어 주세요', 'Could not search note text. Try typing again')}</Empty>}
          {papers.status === 'error' && <Empty className="sr-empty">{t('논문을 찾지 못했습니다. 찾을 말을 다시 적어 주세요', 'Could not search papers. Try typing again')}</Empty>}
          {/* references.bib를 읽지 못하면 문헌노트에서만 찾고 까닭을 알린다 */}
          {library && paperNow?.error && <Empty className="sr-empty">{t(`논문은 문헌노트에서만 찾았습니다. ${paperNow.error}`, `Papers were searched only in literature notes. ${paperNow.error}`)}</Empty>}
          {records.status === 'error' &&<Empty className="sr-empty">{t('기록을 찾지 못했습니다. 찾을 말을 다시 적어 주세요', 'Could not search records. Try typing again')}</Empty>}
          {records.status === 'pending' && concepts.status !== 'pending' && !flat.length && <Empty className="sr-empty">{t('기록 찾는 중…', 'Searching records…')}</Empty>}
          {concepts.status === 'pending' && <Empty className="sr-empty">{t('개념노트 찾는 중…', 'Searching concept notes…')}</Empty>}
          {concepts.status === 'error' && <Empty className="sr-empty">{t('개념노트를 찾지 못했습니다. 찾을 말을 다시 적어 주세요', 'Could not search concept notes. Try typing again')}</Empty>}
          {aboutMissing && !about.failed && <Empty className="sr-empty">{t('소개 찾는 중…', 'Searching About…')}</Empty>}
          {about.failed && <Empty className="sr-empty">{t('소개를 불러오지 못했습니다. 새로 고친 뒤 다시 찾아 주세요', 'Could not load the About text. Reload, then search again')}</Empty>}
          {failed && <Empty className="sr-empty">{t('프로젝트 노트 목록을 읽지 못했습니다. 개념노트와 화면만 찾습니다', 'Could not read project notes. Searching only concept notes and screens')}</Empty>}
        </div>
        <div className="sr-foot"><span><kbd>↑</kbd><kbd>↓</kbd> {t('고르기', 'Select')}</span><span><kbd>Enter</kbd> {t('열기', 'Open')}</span><span><kbd>Esc</kbd> {t('닫기', 'Close')}</span><span><kbd>/</kbd> {t('어디서나 검색 열기', 'Open search anywhere')}</span></div>
      </div>
    </div>
  )
}
