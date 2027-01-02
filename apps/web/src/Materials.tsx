import { displayName } from '@rw/core'
import { PdfElsewhere } from './PdfElsewhere'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { NoteCites, NoteCitesPortal, revealCite, type CiteItem } from './NoteCites'
import { useQueryClient } from '@tanstack/react-query'
import { api, type BibEntry, type LibraryInfo, type MaterialFile, type ResearchApi } from './api'
import { useMaterials, usePapers } from './projectQueries'
import { qk } from './queries'
import { CommentablePdf, paperTarget } from './Comments'
import { useSideCommentTo } from './outputComments'
import { useDragHeight } from './dragHeight'
import { go, type Route } from './router'
import { Icon } from './icons'
import { CITE_EVENT, citeKeys } from './citeKeys'
import { LIBRARY_SOURCE, loadCitedBib } from './citedBib'
import { store } from './store'
import { t, HERE, onWindows } from './i18n'
import { Button, TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { PaneHead } from './parts/PageHead'
import { useScreenBar } from './phone/screen'
import { usePhone } from './phoneLayout'
import { SideLabel, SideRow } from './parts/SideRow'

/**
 * 사이드바의 "논문·파일": 실제로 가진 PDF·파일(workbench/materials/)만.
 * - 10/5 "옮기기": 라이브러리 bib에 있는 논문의 PDF는 여기 두지 않고,
 *   맨 위 한 줄 "논문 N편"이 논문 라이브러리의 이 프로젝트 목록으로 간다. 라이브러리에 없는 논문 PDF와 논문이 아닌 파일만 남는다.
 * - 논문 PDF(bib 키와 이름이 같은 파일)는 눌러서 작업 화면에 연다. PDF가 없는 bib 논문은 인용한 노트 화면(CitedPapers)에서 받는다.
 * - 파일: PDF·그림은 작업 화면에, 발표자료(pptx·key)는 맥 앱으로 연다.
 * - 이 묶음에 파일을 끌어다 놓으면 materials/에 올린다.
 */
const NO_MATERIALS = { bib: [] as BibEntry[], files: [] as MaterialFile[] }

/**
 * 참고 자료 = 이 연구 밖에서 온 것(논문, 원자료 PDF · 데이터 · 발표자료). 자료 폴더 안의 Markdown · 텍스트는 우리가 쓴 글이라
 * 참고 자료에 넣지 않는다 (10/29 09:59 "노트 파일이 참고자료에 있으면 이상"). 파일 탭에서는 그대로 보인다.
 */
export const isOwnWriting = (name: string) => /\.(md|markdown|txt)$/i.test(name)

/** HTML 문서(발표 슬라이드 · 강의 자료)는 작업 화면에서 연다. 서버가 출처 없는 sandbox로 보내 앱 API에 닿지 못한다 (hostGuard.ts) */
const isHtml = (name: string) => /\.html?$/i.test(name)

export function MaterialsNav({ rid, rapi, route, onSaved, library, onLibraryChanged }: {
  rid: string; rapi: ResearchApi; route: Route; onSaved(msg: string): void; library: LibraryInfo | null; onLibraryChanged(): void
}) {
  const client = useQueryClient()
  // 화면 캐시: 사이드바의 참고 자료 수와 같은 자료를 나눠 쓴다
  const materialList = useMaterials(rid)
  const data = materialList.data ?? (materialList.isError ? NO_MATERIALS : null)
  const [over, setOver] = useState(false)
  const papers = usePapers().data ?? null

  const openDoc = (name: string) => go({ page: 'doc', rid, name })
  const on = (name: string) => route.page === 'doc' && route.name === name
  const openFile = (f: MaterialFile) => {
    if (f.kind === 'pdf' || f.kind === 'image' || isHtml(f.name)) return openDoc(f.name)
    rapi.openMaterial(f.name).then(() => onSaved(onWindows ? t(`기본 앱으로 열었습니다 — ${f.name}`, `Opened in the default app: ${f.name}`) : t(`맥 앱으로 열었습니다 — ${f.name}`, `Opened in the Mac app: ${f.name}`))).catch((err: Error) => onSaved(err.message))
  }
  const drop = async (e: React.DragEvent) => {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    for (const f of files) {
      try { await rapi.uploadMaterial(f); onSaved(t(`자료에 넣었습니다 — ${f.name}`, `Added to materials: ${f.name}`)) } catch (err) { onSaved(t(`넣지 못했습니다 — ${(err as Error).message}`, `Could not add: ${(err as Error).message}`)) }
    }
    void client.invalidateQueries({ queryKey: qk.materials(rid) })
  }

  const others = (data?.files ?? []).filter((f) => !f.bibKey && !isOwnWriting(f.name))
  // 실제로 가진 PDF·파일만 (bib에만 있는 논문은 인용한 노트 화면에서, 10/3 피드백)
  const inLibrary = new Set(papers?.library ? papers.papers.map((p) => p.key) : [])
  const owned = (data?.bib ?? []).filter((e) => e.file && !inLibrary.has(e.key))
  const mine = papers?.library ? papers.papers.filter((p) => p.projects.includes(rid)).length : 0
  return (
    <div className={`materials${over ? ' drop' : ''}`} data-ui="자료"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)} onDrop={(e) => void drop(e)}>
      {/* 두 묶음: 논문(라이브러리 · 가진 논문 PDF)과 원자료(바깥에서 받은 파일), 10/29 시안 2절 */}
      {(papers?.library || owned.length > 0) && others.length > 0 && <SideLabel>{t('논문', 'Papers')}</SideLabel>}
      {papers?.library && (
        <SideRow className="mat" icon={Icon.papers} label={<>{t(`논문${mine > 0 ? ` ${mine}편` : ''}`, `Papers${mine > 0 ? ` ${mine}` : ''}`)} <span className="muted">· {t('논문 라이브러리', 'Paper library')}</span></>} data-ui="논문 라이브러리로" title={t('논문 라이브러리에서 이 프로젝트에 표시된 논문', 'Papers marked for this project in the paper library')} onClick={() => go({ page: 'shelf', filter: `project:${rid}` })} />
      )}
      {/* 부품 예외: 누르지 않는 안내라 SideRow(단추)가 아니다 */}
      {data && !papers?.library && owned.length === 0 && others.length === 0 && <div className="nav muted"><span className="label">{t('가진 PDF·파일이 없습니다. 파일을 여기로 끌어다 놓으세요', 'No PDFs or files yet. Drag files here')}</span></div>}
      {owned.map((e) => (
        <div key={e.key} className="mat-row">
          <SideRow className="mat" on={on(e.file!)} icon={Icon.pdf} label={<>{shortAuthors(e.author)}{e.year ? ` ${e.year}` : ''} <span className="muted">· {e.title ?? e.key}</span></>} data-ui="논문" data-ui-item={e.key} title={[e.title, e.author, [e.journal, e.year].filter(Boolean).join(' '), e.eprint && `arXiv:${e.eprint}`, `@${e.key}`].filter(Boolean).join('\n')} onClick={() => openDoc(e.file!)} />
          {library?.path && (
            <button className="mat-act" title={library.notes.some((n) => n.kind === 'paper' && n.id === e.key) ? t('문헌노트 열기 (공유 라이브러리)', 'Open literature note (shared library)') : t('문헌노트 만들기 — 요약·핵심 주장·방법·질문 (공유 라이브러리)', 'Create literature note: summary, key claims, method, questions (shared library)')}
              onClick={() => {
                api.createPaper(rid, e.key).then((r) => { if (r.created) { onLibraryChanged(); onSaved(t('문헌노트를 만들었습니다', 'Created the literature note')) } go({ page: 'paper', rid, id: r.id }) }).catch((err: Error) => onSaved(err.message))
              }}>{library.notes.some((n) => n.kind === 'paper' && n.id === e.key) ? t('문헌노트', 'Literature note') : `＋ ${t('문헌노트', 'Literature note')}`}</button>
          )}
        </div>
      ))}
      {others.length > 0 && (papers?.library || owned.length > 0) && <SideLabel>{t('원자료', 'Source files')}</SideLabel>}
      {others.map((f) => (
        <SideRow key={f.name} className="mat" on={on(f.name)} icon={f.kind === 'slides' ? Icon.slides : f.kind === 'image' ? Icon.image : Icon.pdf} label={f.name} data-ui="자료 파일" data-ui-item={f.name} title={`${f.name} · ${(f.size / 1024 / 1024).toFixed(1)}MB${f.kind === 'slides' ? `\n${t('누르면 맥 앱(Keynote·PowerPoint)으로 엽니다', 'Click to open in the Mac app (Keynote, PowerPoint)')}` : ''}`} onClick={() => openFile(f)}>
          {f.kind === 'slides' && <span className="meta">{t(HERE.onKo, HERE.onEn)}</span>}</SideRow>
      ))}
    </div>
  )
}

/** "Sample, Bea and Tester, Theo and Example, Ada E." → "Sample–Tester–Example", 넷 이상이면 "Sample 외" */
export function shortAuthors(author?: string): string {
  if (!author) return ''
  const names = author.split(/\s+and\s+/).map((a) => (a.includes(',') ? a.split(',')[0]! : a.trim().split(/\s+/).pop()!).trim())
  const others = names.at(-1)?.toLowerCase() === 'others'
  const last = others ? names.slice(0, -1) : names
  return last.length > 3 || (others && last.length) ? `${last[0]} ${t('외', 'et al.')}` : last.join('–')
}

const NO_BOXES: never[] = []

/** 자료 탭: materials/의 PDF · 그림 · HTML */
export function DocTab({ rid, name, rapi }: { rid: string; name: string; rapi: ResearchApi }) {
  const url = rapi.materialUrl(name)
  const isPdf = /\.pdf$/i.test(name), to = useSideCommentTo(rid), phone = usePhone()
  useScreenBar(phone ? { title: name, items: [{ label: t('새 창', 'New window'), ui: '새 창에서 열기', lead: Icon.external, onClick: () => { window.open(url, '_blank', 'noreferrer') } }] } : null)
  return (
    <div className="ws-doc pdf-tab" data-ui="자료 보기">
      {!phone && <PaneHead ui="머리줄">
        <span className="crumb">{t('자료', 'Materials')} · <b>{name}</b></span>
        <span className="sp" />
        <Button href={url} target="_blank" rel="noreferrer">{t('새 창', 'New window')}</Button>
      </PaneHead>}
      {isPdf
        ? <CommentablePdf rid={rid} target={paperTarget(name)} url={url} file={{ ref: `workbench/materials/${name}`, name, read: true }} to={to} highlight={NO_BOXES} onPick={() => undefined} />
        : isHtml(name)
        ? <iframe className="doc-html" title={name} src={url} sandbox="allow-scripts allow-popups" />
        : <div className="scroll" style={{ display: 'grid', placeItems: 'center', padding: 'var(--sp-4)' }}><img src={url} alt={name} style={{ maxWidth: '100%' }} /></div>}
    </div>
  )
}

export { citeKeys }

/**
 * 노트가 인용한 논문 (10/3 피드백): 노트에서 참고하는 논문 정보는 노트 화면에서 본다.
 * 사이드바 "논문·파일"에는 실제로 가진 PDF·파일만 둔다.
 * 10/6 D13: 읽는 본문 끝에 두고 펼침은 프로젝트·파일마다 기억한다.
 * 원문 편집기가 열린 칸에서는 아래에 두고, 위 경계를 끌어 높이를 바꾼다.
 * 머리줄에 어느 파일이 인용한 것인지 적는다 (옆 칸에 연 개념노트의 인용과 헷갈리지 않게).
 */
/**
 * 인용한 논문 하나의 문헌노트 행동 (12/12 시안 3판). 정보 칸 「인용한 논문」 목록은 만들지 않고 있을 때만 글자 링크,
 * 원고(.tex) 붙박이 칸은 그대로 「문헌노트 만들기」(있으면 「문헌노트」) 단추
 */
export function citedNoteAction({ inInfo, hasNote, canCreate }: { inInfo: boolean; hasNote: boolean; canCreate: boolean }): 'link' | 'create' | null {
  if (inInfo) return hasNote ? 'link' : null
  return canCreate ? 'create' : null
}
/** 노트 본문의 인용 키와 bib, 고른 논문의 행동 · 서지 (붙박이 칸 CitedPapers와 정보 칸 「인용한 논문」이 함께 쓴다) */
export function useCitedPapers({ rid, rapi, text, library, onSaved, onLibraryChanged }: {
  rid: string; rapi: ResearchApi; text: string; library?: LibraryInfo | null; onSaved(msg: string): void; onLibraryChanged?(): void
}) {
  const [bib, setBib] = useState<BibEntry[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const keys = citeKeys(text)
  const keyList = keys.join(',')
  // 프로젝트 bib에 없는 키는 공유 라이브러리 references.bib에서 찾는다
  useEffect(() => { void loadCitedBib(rapi, keyList ? keyList.split(',') : []).then(setBib) }, [rapi, tick, keyList])
  // 정리하지 않은 인용 (명세 87): 문헌노트도 개념노트 출처도 없는 키. 문헌노트를 만들면 library가 바뀌어 다시 읽는다
  const [unsorted, setUnsorted] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    if (!keyList) return
    let live = true
    rapi.unsummarizedCites().then((r) => { if (live) setUnsorted(new Set(r.items.map((i) => i.key))) }).catch(() => { if (live) setUnsorted(new Set()) })
    return () => { live = false }
  }, [rapi, keyList, library])
  const byKey = new Map((bib ?? []).map((e) => [e.key, e]))
  const fetchPaper = (e: BibEntry) => {
    setBusy(e.key)
    rapi.fetchPaper(e.key).then((f) => { setTick((t) => t + 1); onSaved(t(`arXiv에서 받았습니다 — ${e.title ?? e.key}`, `Downloaded from arXiv: ${e.title ?? e.key}`)); go({ page: 'doc', rid, name: f.name }) })
      .catch((err: Error) => onSaved(t(`받지 못했습니다 — ${err.message}`, `Could not download: ${err.message}`))).finally(() => setBusy(null))
  }
  /** 이 파일에서 그 키를 인용한 줄 */
  const linesOf = (k: string) => text.split('\n').flatMap((l, i) => (citeKeys(l).includes(k) ? [i + 1] : []))
  /** lines를 주면 「인용한 줄」도 그린다 (정보 칸 목록은 줄을 따로 그린다) */
  const detail = (k: string, lines?: { onReveal?(line: number): void }) => {
    const e = byKey.get(k)
    const hasNote = library?.notes.some((n) => n.kind === 'paper' && n.id === k)
    // 공유 라이브러리의 논문: PDF는 논문 라이브러리에서 본다 (프로젝트 자료로 받지 않는다, 10/5 "옮기기")
    const shared = e?.source === LIBRARY_SOURCE
    const at = lines ? linesOf(k) : []
    const onReveal = lines?.onReveal
    /** 정보 칸 「인용한 논문」 목록: 인용한 줄을 목록이 따로 그리므로 lines 없이 부른다 */
    const noteAct = citedNoteAction({ inInfo: !lines, hasNote: !!hasNote, canCreate: !!e && !!library?.path })
    return <>
      {lines && <div className="cd-title">{e?.title ?? `@${k}`}</div>}
      {unsorted.has(k) && <div className="muted" data-ui="정리 안 함">{t('정리 안 함: 문헌노트를 만들거나 개념노트 sources:에 넣으면 사라집니다', 'Not summarized: create a literature note or add it to a concept note\'s sources: to clear this')}</div>}
      {/* 항목의 행동은 작은 테두리 버튼, 인용한 줄 · 바깥 링크는 글자 링크 (11/29 사용자 결정) */}
      <div className="cd-actions">
        {shared && <Button sm onClick={() => go({ page: 'shelf', open: k })}>{t('라이브러리에서 열기', 'Open in the library')}</Button>}
        {!shared && e?.file && <Button sm onClick={() => go({ page: 'doc', rid, name: e.file! })}>{t('PDF 보기', 'View PDF')}</Button>}
        {!shared && e && !e.file && e.eprint && <Button sm disabled={busy === k} onClick={() => fetchPaper(e)}>{busy === k ? t('받는 중', 'Downloading') : t('PDF 받기', 'Download PDF')}</Button>}
        {/* PDF가 없으면 찾아갈 곳 (10/31 23:40 진행): DOI가 있으면 출판사 페이지, 없으면 Google Scholar 검색 */}
        {!shared && e && !e.file && !e.eprint && <span className="muted">{t('PDF 없음', 'No PDF')}</span>}
        {!shared && e && !e.file && !e.eprint && <PdfElsewhere doi={e.doi} title={e.title ?? k} />}
        {/* 정보 칸 목록(lines 없음)에서는 문헌노트를 만들지 않는다: 문헌 라이브러리의 정보 칸에서 만들고, 있으면 여기서 글자 링크로 연다 (12/12 시안 3판).
            원고(.tex) 붙박이 칸(lines 있음)은 그대로 만든다 */}
        {noteAct === 'link' && <TextButton onClick={() => go({ page: 'paper', rid, id: k })}>{t('문헌노트', 'Literature note')}</TextButton>}
        {noteAct === 'create' && (
          <Button sm onClick={() => api.createPaper(rid, k).then((r) => { if (r.created) { onLibraryChanged?.(); onSaved(t('문헌노트를 만들었습니다', 'Created the literature note')) } go({ page: 'paper', rid, id: r.id }) }).catch((err: Error) => onSaved(err.message))}>
            {hasNote ? t('문헌노트', 'Literature note') : t('문헌노트 만들기', 'Create literature note')}</Button>
        )}
        {at.length > 0 && <span className="muted">{t('인용한 줄', 'Cited on lines')}</span>}
        {at.map((n) => onReveal ? <TextButton key={n} onClick={() => onReveal(n)}>{t(`${n}줄`, String(n))}</TextButton> : <span key={n} className="muted">{t(`${n}줄`, String(n))}</span>)}
      </div>
      {e ? <div className="muted">{e.author?.split(/\s+and\s+/).map(displayName).join(', ')}</div> : <div className="muted">{t('bib에 없는 키입니다. references.bib나 프로젝트 bib에 더하면 여기에 보입니다.', 'This key is not in the bib. Add it to references.bib or the project bib to see it here.')}</div>}
      {e && <div className="muted">{[e.journal, e.year, e.eprint && `arXiv:${e.eprint}`, e.doi && `doi:${e.doi}`].filter(Boolean).join(' · ')} <span className="mono">@{k}</span></div>}
    </>
  }
  return { keys, bib, byKey, linesOf, detail, unsorted }
}

export function CitedPapers({ rid, rapi, text, file, library, onSaved, onLibraryChanged, onReveal, docked = false }: {
  rid: string; rapi: ResearchApi; text: string; file: string; library?: LibraryInfo | null; onSaved(msg: string): void; onLibraryChanged?(): void
  /** 원문 편집기 아래 칸에 둘 때만 높이를 제한하고 경계를 끌 수 있다. */
  docked?: boolean
  /** 인용한 줄로 가기 (편집기가 있을 때) */
  onReveal?(line: number): void
}) {
  const { keys, bib, byKey, detail, unsorted } = useCitedPapers({ rid, rapi, text, library, onSaved, onLibraryChanged })
  const openKey = `rw-cited-open:${JSON.stringify([rid, file])}`
  const [openState, setOpenState] = useState(() => ({ key: openKey, value: store.get(openKey, false) }))
  // 같은 컴포넌트가 다른 파일을 받는 순간에도 앞 노트의 펼침을 보여 주지 않는다.
  const open = openState.key === openKey ? openState.value : store.get(openKey, false)
  const setOpen = (value: boolean) => { setOpenState({ key: openKey, value }); store.set(openKey, value) }
  const [height, startDrag] = useDragHeight('rw-cited-height', 160)
  const [picked, setPicked] = useState<string | null>(null)
  // 본문의 [n]을 누르면(MarkdownNote의 CITE_EVENT) 펼치고 그 논문을 골라 보이게 한 뒤 잠깐 하이라이트한다 (10/7 19:42)
  const box = useRef<HTMLDivElement>(null)
  const shown = keys.length > 0 && !!bib
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onCite = (event: Event) => {
      const key = (event as CustomEvent<string>).detail
      setOpenState({ key: openKey, value: true }); store.set(openKey, true); setPicked(key)
      requestAnimationFrame(() => {
        const item = [...el.querySelectorAll<HTMLElement>('.cited-item')].find((b) => b.dataset.uiItem === key)
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        item?.classList.remove('flash'); void item?.offsetWidth; item?.classList.add('flash')
      })
    }
    el.addEventListener(CITE_EVENT, onCite)
    return () => el.removeEventListener(CITE_EVENT, onCite)
  }, [shown, openKey])
  if (!shown) return null
  const cur = picked && keys.includes(picked) ? picked : keys[0]!
  return (
    <div ref={box} className={`cited${open ? ' open' : ''}${docked ? ' cited-docked' : ''}`} data-ui="인용한 논문">
      {open && docked && <div className="row-resizer" onPointerDown={startDrag} role="separator" aria-label={t('인용한 논문 패널 경계 — 끌어서 높이 조절', 'Cited papers border: drag to resize')} />}
      <button className="cited-head" aria-expanded={open} title={open ? t('접기', 'Collapse') : t('펼치기', 'Expand')} onClick={() => setOpen(!open)}>
        <span className="chev" aria-hidden>›</span>{t('인용한 논문', 'Cited papers')} <span className="muted">{keys.length}</span>{file && <span className="muted cited-src" title={file}>· {t(`${file.split('/').pop()}에서`, `from ${file.split('/').pop()}`)}</span>}
      </button>
      {/* 10/4 대화 "VS Code 터미널처럼 칸 안에서 골라서 보기": 왼쪽 목록에서 고르면 오른쪽에 그 논문 하나 (긴 목록을 스크롤하지 않게) */}
      {open && <div className="cited-body cited-split" style={docked ? { height } : undefined}>
        <ul className="cited-list" role="listbox" aria-label={t('인용한 논문', 'Cited papers')}>
          {keys.map((k, i) => {
            const e = byKey.get(k)
            return (
              <li key={k}><button role="option" aria-selected={cur === k} className={`cited-item${cur === k ? ' on' : ''}`} data-ui="인용 논문" data-ui-item={k} onClick={() => setPicked(k)}>
                <span className="num">[{i + 1}]</span><span className="label">{e ? `${shortAuthors(e.author)}${e.year ? ` ${e.year}` : ''}` : `@${k}`}</span>
                {unsorted.has(k) && <Tag line dim className="cited-unsorted" title={t('문헌노트도 개념노트 출처도 없습니다', 'No literature note and no concept note cites it')}>{t('정리 안 함', 'Not summarized')}</Tag>}
              </button></li>
            )
          })}
        </ul>
        <div className="cited-detail" data-ui="인용 논문 자세히">{cur && detail(cur, { onReveal })}</div>
      </div>}
    </div>
  )
}

/**
 * 프로젝트 Markdown 노트가 인용한 논문을 정보 칸 「인용한 논문」 보기에 그린다 (명세 70 정보 패널, 개념노트와 같은 목록 NoteCites).
 * 본문 끝의 칸 대신이다. 원고(.tex) 화면은 붙박이 칸 CitedPapers를 그대로 쓴다
 */
export function NoteCitedPapers({ rid, rapi, text, library, onSaved, onLibraryChanged, root, active }: {
  rid: string; rapi: ResearchApi; text: string; library?: LibraryInfo | null; onSaved(msg: string): void; onLibraryChanged?(): void
  /** 본문 스크롤 칸 (인용한 줄로 갈 때) */
  root: RefObject<HTMLElement | null>
  /** 이 노트가 지금 칸에서 보일 때만 그린다 */
  active: boolean
}) {
  const { keys, bib, byKey, linesOf, detail } = useCitedPapers({ rid, rapi, text, library, onSaved, onLibraryChanged })
  const items: CiteItem[] = keys.map((k, i) => {
    const e = byKey.get(k)
    const who = e ? shortAuthors(e.author) : undefined
    return { key: k, num: i + 1, label: e ? `${who}${e.year ? ` ${e.year}` : ''}` : `@${k}`, title: e?.title, sortAuthor: who ?? k, year: e?.year }
  })
  return <NoteCitesPortal active={active} count={keys.length}>
    {bib && <NoteCites items={items} lines={linesOf} detail={(k) => detail(k)} onLine={(k, i) => revealCite(root.current, k, i)} />}
  </NoteCitesPortal>
}
