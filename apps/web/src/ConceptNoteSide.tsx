import { SubjectNames, SubjectPicker, useSubjects } from './SubjectPicker'
import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { NoteCites, citeLines, revealCite, type CiteItem } from './NoteCites'
import { api, conceptsApi, type ConceptMd, type ConceptRow, type ConceptSources, type ConceptUse, type LibraryInfo } from './api'
import { Icon } from './icons'
import { go } from './router'
import { setInfoEditing, setRightSlot, useInfoEditing, useInfoToolsOwner } from './noteScreen'
import { BasicInfo, InfoEditButton, InfoFacts, lastChangeText, useLastChange } from './DocInfo'
import { InfoViews, LinkGroup, NoLinks } from './InfoViews'
import { InfoSection } from './RightSidebar'
import { plural, t } from './i18n'
import { PluginInfoSections } from './plugins'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { NoteHistorySide, useNoteHistory } from './NoteHistory'
import { LIBRARY_RID } from '@rw/core'

import { Button, IconButton, TextButton } from './parts/Button'

/** 개념노트 본문 파일 (라이브러리 저장소 기준): 이력 · 노트 문서 경로가 쓴다 */
export const conceptFile = (id: string) => `concepts/${id}.md`

/**
 * 개념노트의 문서 정보 (10/4 18:09 "미완성 태그와 문서 정보 등은 우측 사이드바로 모으자", 11/30 「화면 결정 모음」 8f 문서 정보 칸 한 양식).
 * 맨 위 공통 절 「기본정보」(DocInfo.tsx): 종류 · 상태(확인함과 날짜 · 미완성과 그 까닭 · 잠김) · 파일 · 고친 때. 이름은 본문 맨 위 큰 제목이라 숨기고, 요약 칸은 개념노트에 없다.
 * 그 아래 개념노트만의 절 「개념노트」(한 줄 값이라 접지 않는 InfoFacts): 분류 · 다른 이름 · 공부. 목록 절(가리키는 개념 · 노트 없는 링크 …)은 ConceptSidePanel.
 * 평소에는 값만, 머리줄 연필을 켜면 확인 고르기 · 잠그기 · 분류 고르기가 열린다(11/30: 늘 바로 고치던 분류도 연필 뒤로, 요구 19)
 */
export type ReviewChoice = 'none' | 'todo' | 'ok'
export interface DocState { onSubjects(ids: string[]): Promise<void>; note: ConceptMd; busy: boolean; onReview(c: ReviewChoice): void; onLock(on: boolean): void }
const REVIEW: { v: ReviewChoice; label: ReactNode; title: string }[] = [
  { v: 'none', label: <><i className="mark-ico" aria-hidden>{Icon.unchecked}</i> {t('확인 전', 'Not reviewed')}</>, title: t('확인 표시를 뺍니다', 'Removes the review mark') },
  { v: 'ok', label: <><i className="mark-ico" aria-hidden>{Icon.check}</i> {t('확인함', 'Reviewed')}</>, title: t('내용을 읽고 맞다고 확인했을 때. 본문이 바뀌면 "확인 뒤 고침"으로 바뀝니다', 'When you have read and confirmed the content. If the text changes, it becomes "Edited after review"') },
]
export function ConceptDocInfo({ id, doc }: { id: string; doc: DocState }) {
  const { note, busy, onReview } = doc
  const { tree, error } = useSubjects(id, note.hash)
  const m = note.meta
  // Existing none/todo/changed values share one on-screen confirmation state.
  const cur: ReviewChoice = note.checked === 'ok' ? 'ok' : 'none'
  const editing = useInfoEditing()
  // 이력 보기와 고치기 연필은 정보 칸(ConceptSidePanel)이 알린다: 링크 · 인용 보기에서도 ⋯에 이력 보기가 있게 (명세 70)
  const history = useNoteHistory()
  useEffect(() => () => setInfoEditing(false), [])
  // 고친 때: 노트 파일이 바뀔 때(hash) 다시 읽는다
  const last = useLastChange(`${id}|${note.hash}`, () => conceptsApi.lastChange(id))
  if (history.on) return <NoteHistorySide key={id} rid={LIBRARY_RID} file={conceptFile(id)} />
  const reviewedAt = (note.checked === 'ok' || note.checked === 'changed') && m.checked?.at
  const state = <div className="cn-review">
    {editing
      ? <Segmented small role="radiogroup" aria-label={t('상태', 'Status')}>
        {REVIEW.map((r) => <button key={r.v} className={cur === r.v ? 'on' : ''} role="radio" aria-checked={cur === r.v} disabled={busy} title={r.title} onClick={() => { if (cur !== r.v) onReview(r.v) }}>{r.label}</button>)}
      </Segmented>
      : <span className="cn-review-value">{cur === 'ok' ? <><i className="mark-ico" aria-hidden>{Icon.check}</i> {t('확인함', 'Reviewed')}</> : <><i className="mark-ico" aria-hidden>{Icon.unchecked}</i> {note.checked === 'changed' ? t('확인 뒤 고침', 'Edited after review') : t('확인 전', 'Not reviewed')}</>}</span>}
    {reviewedAt && <span className="muted">{reviewedAt}</span>}
    {editing && note.checked === 'changed' && <span className="muted" title={t(`${m.checked?.at ?? ''}에 확인했습니다`, `Reviewed at ${m.checked?.at ?? ''}`)}>{t('다시 확인하려면 ✓ 확인함', 'Click ✓ Reviewed to review again')}</span>}
    {note.unfinished.length > 0 && <Tag className="cn-state" title={t('빈 절, TODO 표시, 제목·틀뿐인 노트를 앱이 찾아 붙입니다', 'The app adds this for empty sections, TODO marks, and notes with only a title or outline')}>{t('미완성', 'Unfinished')}</Tag>}
    {!editing && m.locked && <Tag className="cn-state" title={t('앱과 에이전트가 이 노트를 고치지 않습니다', 'The app and agents do not edit this note')}>{t('잠김', 'Locked')}</Tag>}
    {editing && <label className="check" data-ui="고치기 잠금" title={t('잠그면 앱과 에이전트가 이 노트를 고치지 않습니다. 잠긴 노트도 연필을 누르면 고치는 동안만 풀립니다', 'When locked, the app and agents do not edit this note. The pencil still unlocks it while you edit')}>
      <input type="checkbox" checked={!!m.locked} disabled={busy} onChange={(e) => doc.onLock(e.target.checked)} />{t('잠그기', 'Lock')}
    </label>}
    {note.unfinished.length > 0 && <ul className="cn-why">{note.unfinished.map((u) => <li key={u}>{u}</li>)}</ul>}
  </div>
  const known = (m.subjects ?? []).filter((s) => tree?.items.some((x) => x.id === s))
  // 분류: 분류 목록(subjects.yaml)이 있으면 평소 칩(SubjectNames, 논문 · 그림과 같게) · 연필을 켜면 고르기, 목록에 없는 id는 글로. 목록이 없으면 머리말 subject 글 그대로
  const subjects = tree?.enabled
    ? (editing ? <SubjectPicker tree={tree} value={m.subjects ?? []} disabled={busy} onChange={doc.onSubjects} />
      : known.length > 0 ? <SubjectNames tree={tree} value={known} /> : (m.subjects ?? []).length > 0 && (m.subjects ?? []).join(', '))
    : m.subject
  return (
    <div className={`cn-info${editing ? ' editing' : ''}`} data-ui="문서 정보">
      <BasicInfo act={<InfoEditButton />}
        kind={t('개념노트', 'Concept note')}
        state={state}
        wide={editing ? ['state'] : []}
        file={<code title={`shared-library/concepts/${id}.md`}>{id.split('/').pop()}.md</code>}
        changed={lastChangeText(last)}
      />
      {/* 개념노트만의 한 줄 값 (접지 않음, 8d). 분류는 연필을 켜면 고르기 (11/30: 늘 바로 고치던 분류도 연필 뒤로) */}
      <InfoFacts label={t('개념노트', 'Concept note')} ui="개념노트 절" wide={editing ? ['분류'] : []} rows={[
        ['분류', t('분류', 'Subject'), (subjects || error) && <>{subjects}{error && <p className="error">{error}</p>}</>],
        ['다른 이름', t('다른 이름', 'Aliases'), m.aliases.length > 0 && m.aliases.join(', ')],
        ['공부', t('공부', 'Study'), m.study && <span title={m.study}>{t('Study에서 옮김', 'Moved from Study')}</span>],
      ]} />
    </div>
  )
}

/** 문헌을 여는 주소: arXiv가 있으면 arXiv, 아니면 DOI */
export function sourceUrl(e: { eprint?: string; doi?: string }): string | undefined {
  return e.eprint ? `https://arxiv.org/abs/${e.eprint}` : e.doi ? `https://doi.org/${e.doi}` : undefined
}

/** "Example et al. 2022" — bib의 author(성, 이름 and …)와 year로 */
export function citeLabel(e: { author?: string; year?: string; key: string }): string {
  const names = (e.author ?? '').split(/\s+and\s+/).map((a) => (a.includes(',') ? a.split(',')[0]! : a.trim().split(/\s+/).pop() ?? '').replace(/[{}]/g, '').trim()).filter(Boolean)
  if (!names.length) return e.key
  const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]}, ${names[1]}` : `${names[0]} et al.`
  return `${who}${e.year ? ` ${e.year}` : ''}`
}

/**
 * 개념노트가 인용한 논문 (명세 70 정보 패널: 본문 끝의 출처 목록을 정보 칸 「인용한 논문」 보기로 옮김). 머리말 sources + 본문 [@키] (references.bib에서).
 * 노트에 글로 적지 않고 앱이 모은다 (2026-10-04 결정). 인용한 줄은 파일 줄 번호이고, 누르면 본문의 그 인용으로 간다
 */
export function ConceptCites({ note, srcs, root, info, rid }: {
  note: ConceptMd; srcs: ConceptSources | null; root: RefObject<HTMLElement | null>
  /** 문헌노트가 있는 논문에 「문헌노트」 글자 링크를 단다 (12/12 시안 3판, 프로젝트 노트 목록과 같게) */
  info?: LibraryInfo | null
  /** 프로젝트 탭이면 그 프로젝트에서 문헌노트를 연다 */
  rid?: string
}) {
  const sources = srcs?.sources ?? []
  // 문헌노트 화면은 프로젝트 안에서 열린다: 이 탭의 프로젝트, 없으면 그 문헌노트를 쓰는 첫 프로젝트, 그것도 없으면 문헌 라이브러리에서 연다
  const openNote = (k: string) => {
    const home = rid ?? info?.usedBy[`paper:${k}`]?.[0]?.rid
    go(home ? { page: 'paper', rid: home, id: k } : { page: 'shelf', open: k })
  }
  const items: CiteItem[] = sources.map((e, i) => ({ key: e.key, num: i + 1, label: e.missing ? e.key : citeLabel(e), title: e.missing ? undefined : e.title, sortAuthor: e.missing ? e.key : citeLabel(e), year: e.missing ? undefined : e.year }))
  const detail = (k: string) => {
    const e = sources.find((x) => x.key === k)
    if (!e) return null
    if (e.missing) return <p className="muted">{t('references.bib에 없는 키입니다. references.bib에 더하면 여기에 보입니다', 'This key is not in references.bib. Add it there to see it here')}</p>
    const url = sourceUrl(e)
    return <>
      <div className="nc-acts">
        <Button sm onClick={() => go({ page: 'shelf', open: k })}>{t('라이브러리에서 열기', 'Open in the library')}</Button>
        {url && <Button sm href={url} target="_blank" rel="noreferrer">{t('논문 페이지', 'Paper page')}</Button>}
        {info?.notes.some((n) => n.kind === 'paper' && n.id === k) && <TextButton onClick={() => openNote(k)}>{t('문헌노트', 'Literature note')}</TextButton>}
      </div>
      <div className="muted">{[e.journal, e.year, e.eprint && `arXiv:${e.eprint}`, e.doi && `doi:${e.doi}`].filter(Boolean).join(' · ')} <span className="mono">@{k}</span></div>
    </>
  }
  return <NoteCites items={items} unsorted={srcs?.unsorted ?? []} detail={detail}
    lines={(k) => citeLines(note.body, k).map((n) => n + note.bodyLine - 1)} onLine={(k, i) => revealCite(root.current, k, i)} />
}

/**
 * 오른쪽 사이드바 (2026-10-04 15:18 피드백 "우측 사이드바에서 하기로"): 메모·할 일, 이 개념을 쓰는 개념, 이 노트가 가리키는 개념.
 * 연결은 색인에서 바로 받는다. 지식 화면에서는 노트 오른쪽 칸, 프로젝트에서는 앱의 맥락 칸에 놓인다.
 */
export function ConceptSidePanel({ id, info, rid, project, doc, slot, onChanged, onSaved }: {
  id: string; info: LibraryInfo | null; rid?: string; project?: string
  /** 읽고 있는 노트: 있으면 맨 위에 문서 정보 */
  doc?: DocState
  /** 프로젝트 탭: 맨 위에 노트 화면이 문서 정보를 그릴 자리 */
  slot?: boolean
  onChanged(): void; onSaved(msg: string): void
}) {
  const [links, setLinks] = useState<{ out: ConceptRow[]; back: ConceptRow[]; missing: string[] } | null>(null)
  const history = useNoteHistory()
  useEffect(() => {
    let live = true
    conceptsApi.links(id).then((l) => { if (live) setLinks(l) }).catch(() => { if (live) setLinks(null) })
    return () => { live = false }
  }, [id, info])
  const chips = (rows: ConceptRow[]) => <div className="cn-facts">{rows.map((r) => <button key={r.id} className="dep-chip" onClick={(ev) => { ev.stopPropagation(); go(rid ? { page: 'concept', rid, id: r.id } : { page: 'library', topic: r.id }) }}>{r.title}</button>)}</div>
  // 목록 절은 앱이 색인에서 계산하므로 비면 연필을 켜도 숨는다 (11/30 8f ②). 목록이라 접는다 (8d)
  const out = links?.out ?? []
  const missing = links?.missing ?? []
  const back = links?.back ?? []
  // 이력 보기와 고치기 연필 (문서 정보가 있을 때): 정보 머리줄 ⋯ · 기본정보 줄 끝
  useInfoToolsOwner({ history: !!(doc || slot), edit: !!(doc || slot) })
  const docInfo = doc ? <ConceptDocInfo id={id} doc={doc} /> : slot ? <div ref={setRightSlot} className="rs-slot" /> : null
  // 이력 보기가 켜지면 정보 칸 전체가 커밋 목록이 된다 (프로젝트 노트와 같다)
  if (docInfo && history.on) return <div className="cn-side-panel">{docInfo}</div>
  // 확장이 낸 절은 본체 절 아래에 (자리 info-section, .agents/design/design-system.md 6절 「확장의 자리」). 노트 정보와 같은 접는 절
  const plugins = <PluginInfoSections at={{ scope: 'concept', id, ...(rid && { rid }) }} frame={(f) => <InfoSection label={f.title} ui="확장 정보 절" item={f.key} act={f.more}>{f.body}</InfoSection>} />
  // 링크 보기 (명세 70 정보 패널): 거는 링크 · 받는 링크 · 노트 없는 링크 · 사용처. 앱이 색인에서 계산하므로 빈 묶음은 숨는다
  const linkBody = <>
    {!out.length && !back.length && !missing.length && <NoLinks />}
    <LinkGroup label={t('거는 링크', 'Links out')} count={out.length} hint={t('이 노트가 [[링크]]로 가리키는 개념노트', 'Concept notes this note links to with [[links]]')} ui="거는 링크">{chips(out)}</LinkGroup>
    <LinkGroup label={t('받는 링크', 'Links in')} count={back.length} hint={t('이 개념을 [[링크]]로 쓰는 개념노트', 'Concept notes that link to this one')} ui="받는 링크">{chips(back)}</LinkGroup>
    {/* 이름을 누르면 「아직 없는 노트」 화면 (11/30 결정 2 B) */}
    <LinkGroup label={t('노트 없는 링크', 'Links without a note')} count={missing.length} hint={t('본문의 [[링크]] 가운데 그 이름의 개념노트가 아직 없는 것', '[[Links]] in the text with no concept note of that name yet')} ui="노트 없는 링크 절">
      <div className="cn-facts">{missing.map((n) => <TextButton key={n} data-ui="노트 없는 링크" data-tip={t('이 이름의 개념노트가 아직 없습니다', 'No concept note with this name yet')} onClick={(ev) => { ev.stopPropagation(); go(rid ? { page: 'concept', rid, id: n } : { page: 'library', topic: n }) }}>{n}</TextButton>)}</div>
    </LinkGroup>
    <ConceptUses id={id} info={info} rid={rid} project={project} onChanged={onChanged} onSaved={onSaved} />
  </>
  // 정보 · 링크 · 인용한 논문 세 보기 (인용 목록은 노트 본문 ConceptNoteView가 그린다)
  return <div className="cn-side-panel"><InfoViews links={out.length + back.length + missing.length} info={<>{docInfo}{plugins}</>} linksBody={linkBody} /></div>
}

/**
 * 쓰는 곳과 인용 (10/4 16:59 피드백 "쓰는 곳이랑 인용 문헌 관리 같이 생각해줘야해").
 * 이 개념을 쓰는 프로젝트마다: 기대는 연구노트, 그리고 개념노트의 출처([1], [2] …)를 그 프로젝트 bib도 갖고 있는지.
 * 원고에서 이 개념을 쓸 때 출처를 빠뜨리지 않게 한다. 같은 논문을 다른 키로 적어도 arXiv 번호·DOI·제목으로 알아본다.
 */
function ConceptUses({ id, info, rid, project, onChanged, onSaved }: {
  id: string; info: LibraryInfo | null; rid?: string; project?: string; onChanged(): void; onSaved(msg: string): void
}) {
  const [uses, setUses] = useState<ConceptUse[] | null>(null)
  const [usesError, setUsesError] = useState('')
  const [srcs, setSrcs] = useState<ConceptSources | null>(null)
  useEffect(() => {
    let live = true
    // 읽지 못한 것을 "쓰는 프로젝트가 없다"로 보이지 않게 오류를 따로 둔다 (11/27 점검).
    conceptsApi.usage(id).then((u) => { if (live) { setUses(u); setUsesError('') } }).catch((e: Error) => { if (live) { setUses(null); setUsesError(e.message) } })
    conceptsApi.sources(id).then((s) => { if (live) setSrcs(s) }).catch(() => { if (live) setSrcs(null) })
    return () => { live = false }
  }, [id, info])
  const link = (r: string, name: string, on: boolean) => {
    api.linkConcept(r, id, on).then(() => { onChanged(); onSaved(on ? t(`${name}에 이 개념노트를 연결했습니다`, `Linked this concept note to ${name}`) : t(`${name}와의 연결을 끊었습니다`, `Unlinked from ${name}`)) }).catch((e: Error) => onSaved(e.message))
  }
  const num = (key: string) => (srcs?.sources.findIndex((s) => s.key === key) ?? -1) + 1
  const label = (key: string) => { const e = srcs?.sources.find((s) => s.key === key); return e && !e.missing ? citeLabel(e) : key }
  const linkedHere = !!rid && !!uses?.some((u) => u.rid === rid && u.linked)
  const editing = useInfoEditing()
  // 쓰는 프로젝트가 없으면 절을 숨긴다. 연필을 켜면 「연결」 단추와 함께 보인다(고칠 수 있는 절이라 「없음」과 ＋, 11/30 8f ②)
  if (!editing && !usesError && !uses?.length) return null
  return (
    <InfoSection label={t('사용처', 'Used in')} count={uses?.length || undefined} ui="쓰는 곳">
      {usesError && <p className="error-text">{t(`사용처를 읽지 못했습니다: ${usesError}`, `Could not read where this is used: ${usesError}`)}</p>}
      {uses?.length === 0 && <p className="muted">{t('아직 쓰는 프로젝트가 없습니다', 'No project uses this yet')}</p>}
      {uses?.map((u) => {
        const have = u.cites.filter((c) => c.projectKey)
        const lack = u.cites.filter((c) => !c.projectKey)
        return (
          <div key={u.rid} className="cn-use">
            <div className="cn-use-head">
              <TextButton className="cn-use-name" onClick={(ev) => { ev.stopPropagation(); go({ page: 'map', rid: u.rid }) }}>{u.project}</TextButton>
              {u.linked && <span className="hover-actions"><IconButton data-ui="개념 연결 끊기" title={t(`연결 끊기 — ${u.project}의 research.yaml concepts:에서 뺍니다`, `Unlink: removes it from concepts: in ${u.project}'s research.yaml`)} aria-label={t('연결 끊기', 'Unlink')} onClick={() => link(u.rid, u.project, false)}>×</IconButton></span>}
            </div>
            {u.notes.length > 0 && <div className="cn-facts">{u.notes.map((n) => <button key={n.file} className="dep-chip" onClick={(ev) => { ev.stopPropagation(); go({ page: 'part', rid: u.rid, file: n.file }) }}>{n.title}</button>)}</div>}
            {u.cites.length > 0 && (
              <p className="cn-use-cites" title={t('이 개념노트의 출처가 프로젝트 bib에도 있는지 (같은 논문을 다른 키로 적어도 arXiv 번호·DOI·제목으로 찾습니다)', "Whether this concept note's sources are also in the project bib (matched by arXiv number, DOI, or title even under a different key)")}>
                {lack.length === 0 ? <>✓ {t(`출처 ${have.length}개 모두 이 프로젝트 bib에 있음`, `All ${plural(have.length, 'source')} are in this project's bib`)}</> : <>{t(`출처 ${u.cites.length}개 중 ${have.length}개가 이 프로젝트 bib에 있음`, `${have.length} of ${plural(u.cites.length, 'source')} are in this project's bib`)}</>}
              </p>
            )}
            {lack.length > 0 && <p className="muted">{t('bib에 없음', 'Not in bib')}: {lack.map((c) => `[${num(c.key)}] ${label(c.key)}`).join(', ')}</p>}
            {have.some((c) => c.projectKey !== c.key) && <p className="muted">{t('다른 키', 'Other keys')}: {have.filter((c) => c.projectKey !== c.key).map((c) => `[${num(c.key)}] ${c.projectKey}`).join(', ')}</p>}
          </div>
        )
      })}
      {editing && rid && uses && !linkedHere && <TextButton className="cn-use-add" data-ui="개념 연결" title={t('프로젝트 전체가 이 개념에 기댄다고 적습니다 (workbench/research.yaml의 concepts:)', 'Records that the whole project relies on this concept (concepts: in workbench/research.yaml)')} onClick={() => link(rid, project ?? t('이 프로젝트', 'this project'), true)}>＋ {t(`${project ?? '이 프로젝트'}에 연결`, `Link to ${project ?? 'this project'}`)}</TextButton>}
    </InfoSection>
  )
}
