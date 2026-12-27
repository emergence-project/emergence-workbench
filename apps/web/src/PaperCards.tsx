import { useEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { papersApi, type PaperRow } from './api'
import { subjectsApi, type SubjectTree } from './api/subjects'
import { HERE, t } from './i18n'
import { Icon } from './icons'
import { fieldChips, groupPapers, type FieldChip } from './paperGroups'
import { authorLine, openPdf, type Ctx } from './PaperTable'
import { PaperTitle } from './PaperTitle'
import { Card } from './parts/Card'
import { CardGrid } from './parts/CardGrid'
import { SecHead } from './parts/PageHead'
import { Tag, TagButton } from './parts/Tag'
import { MoreToggle } from './parts/WidgetGrid'
import { loadPdfjs } from './pdfjs'
import { go } from './router'
import { SubjectPicker } from './SubjectPicker'

/**
 * 논문 목록의 「카드」 보기 (명세 153, 12/27 시안 paper-fields-one): 가로 카드를 분야(라이브러리의 「분류」)마다 묶고, 목록 위에 분야 칩을 둔다.
 * 거르는 상태를 따로 두지 않는다: 칩은 사이드바의 분류와 같은 주소(#/papers/subject:<id>)로 간다
 */

/** 묶음마다 처음에 보이는 카드 수 */
const FOLD = 6
const NO_FIELD = t('분류 없음', 'No subject')
const openField = (id: string) => go({ page: 'shelf', filter: id ? `subject:${id}` : 'unclassified' })

export function PaperCards({ rows, papers, tree, filter, grouped, ctx, picked, onPick, onSaved, onChanged, add }: {
  /** 거르고 정렬한 논문 */
  rows: PaperRow[]
  /** 거르지 않은 모든 논문 (칩의 수) */
  papers: PaperRow[]
  tree: SubjectTree | null; filter?: string; grouped: boolean; ctx: Ctx
  picked: string | null; onPick(k: string | null): void; onSaved(m: string): void
  /** 분류를 고친 뒤: 목록을 다시 읽는다 */
  onChanged(): void
  /** 맨 위에 한 번 두는 더하기 줄 */
  add: ReactNode
}) {
  const fields = tree?.enabled ? tree.items : undefined
  const within = filter?.startsWith('subject:') ? filter.slice(8) : undefined
  const loose = filter === 'unclassified'
  const groups = useMemo(() => (fields && grouped && !loose ? groupPapers(rows, fields, within, NO_FIELD) : null), [rows, fields, grouped, loose, within])
  const chips = useMemo(() => (fields && !loose ? fieldChips(papers, fields, within, NO_FIELD) : []), [papers, fields, loose, within])
  const [open, setOpen] = useState<readonly string[]>([])
  // 여러 분야에 나오는 논문은 누른 자리를 기억해 그 카드가 보이게 한다 (PapersPage가 .pl-at으로 내린다)
  const [at, setAt] = useState<string | null>(null)
  const home = groups?.find((g) => g.id === at && g.rows.some((p) => p.key === picked)) ?? groups?.find((g) => g.rows.some((p) => p.key === picked))
  // 고른 논문이 접힌 곳에 있으면(더한 논문 · 첫 화면에서 고른 논문) 고를 때 한 번 편다. 그 뒤에는 사용자가 접을 수 있다
  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (!home || shown.current === picked) return
    shown.current = picked
    if (home.rows.findIndex((p) => p.key === picked) >= FOLD) setOpen((ids) => (ids.includes(home.id) ? ids : [...ids, home.id]))
  }, [home, picked])
  const cards = (list: PaperRow[], group: string | null) => (
    <CardGrid min="var(--pl-card-width)">
      {list.map((p) => <PaperCard key={p.key} paper={p} ctx={ctx} on={picked === p.key} at={picked === p.key && (group === null || group === home?.id)}
        onClick={() => { setAt(group); onPick(picked === p.key ? null : p.key) }}
        classify={tree?.enabled && !p.subjects.length ? <SubjectPicker tree={tree} value={[]} onChange={async (ids) => {
          try { await subjectsApi.paper(p.key, ids, p.subjectsHash); onSaved(t('분류를 고쳤습니다', 'Updated subjects')) } finally { onChanged() }
        }} /> : undefined} />)}
    </CardGrid>
  )
  return (
    <div className="pl-cards">
      {fields && <FieldChips chips={chips} chosen={loose ? NO_FIELD : within === undefined ? undefined : ctx.subjectName(within)} />}
      {add}
      {groups ? groups.map((g) => {
        const all = open.includes(g.id)
        return (
          <section key={g.id} className="pl-group" data-ui="논문 분야 묶음" data-ui-item={g.id || '분류 없음'}>
            <SecHead><h2>{g.name}</h2><span className="count">{g.rows.length}</span></SecHead>
            {cards(all ? g.rows : g.rows.slice(0, FOLD), g.id)}
            {g.rows.length > FOLD && <MoreToggle more={g.rows.length - FOLD} open={all} ui="논문 더 보기" unit="편"
              onToggle={() => setOpen(all ? open.filter((x) => x !== g.id) : [...open, g.id])} />}
          </section>
        )
      }) : cards(rows, null)}
    </div>
  )
}

/** 분야 칩: 고른 분야는 칠한 칩과 ×(전체 문헌으로), 그 옆에 하위 분야. 고르지 않았으면 가장 위 분야 */
export function FieldChips({ chips, chosen }: { chips: FieldChip[]; chosen?: string }) {
  if (!chips.length && chosen === undefined) return null
  return (
    <div className="pl-fields" data-ui="분야 칩">
      {chosen !== undefined && <Tag label>{chosen}<button type="button" data-tip={t('전체 문헌으로', 'Back to all literature')} aria-label={t(`${chosen} 필터 제거`, `Clear ${chosen}`)} onClick={() => go({ page: 'shelf', list: true })}>×</button></Tag>}
      {chips.map((c) => <TagButton key={c.id} type="button" label line title={c.id || undefined} onClick={() => openField(c.id)}>{c.name} {c.n}</TagButton>)}
    </div>
  )
}

/** 카드 안의 칩 · 고르기를 눌러도 카드가 골라지거나 PDF가 열리지 않게 */
const stop = (e: SyntheticEvent) => e.stopPropagation()

/** 카드의 칩: 분류(칠한 알약, 그 분야로)와 태그(테두리 알약, 그 개념노트로) */
export function PaperChips({ paper: p, subjectName, classify }: { paper: PaperRow; subjectName(id: string): string; classify?: ReactNode }) {
  if (!p.subjects.length && !p.tags?.length && !classify) return null
  return (
    <span className="pl-card-chips" onClick={stop} onDoubleClick={stop}>
      {p.subjects.map((id) => <TagButton key={id} type="button" label data-ui="논문 카드 분류" title={id} onClick={() => openField(id)}>{subjectName(id)}</TagButton>)}
      {classify}
      {p.tags?.map((x) => <TagButton key={x.id} type="button" label line data-ui="논문 카드 태그" title={t('개념노트 열기', 'Open the concept note')} onClick={() => go({ page: 'library', topic: x.id })}>{x.title}</TagButton>)}
    </span>
  )
}

const WHERE = { local: t(HERE.ko, HERE.En), cloud: t('클라우드', 'Cloud'), none: t('PDF 없음', 'No PDF') } as const

/** 논문 카드: 왼쪽 표지, 오른쪽 제목(줄이지 않음) · 저자 · 연도 · 칩 · 프로젝트 · PDF 자리 · 기록 수. 누르면 고르고, 두 번 누르면 PDF를 연다 */
export function PaperCard({ paper: p, ctx, on, at, onClick, classify }: { paper: PaperRow; ctx: Ctx; on: boolean; /** 고른 논문이 여러 번 나올 때 보이게 할 하나 */ at?: boolean; onClick(): void; classify?: ReactNode }) {
  const who = [authorLine(p.authors), p.year].filter(Boolean).join(' · ')
  return (
    <Card link pvLeft on={on} className={`pl-card${at ? ' pl-at' : ''}`} role="button" tabIndex={0} aria-pressed={on} data-ui="논문 카드" data-ui-item={p.key}
      onClick={onClick} onDoubleClick={() => openPdf(p)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick() } }}
      preview={<PaperCover paper={p} />}
      top={<span className="kcard-title is-full"><PaperTitle title={p.title} /></span>}
      bottom={<>
        {p.projects.length > 0 && <span className="kcard-fill">{p.projects.map(ctx.projectTitle).join(', ')}</span>}
        <span className={`where-${p.pdf.where}`}>{WHERE[p.pdf.where]}</span>
        {p.pdf.where === 'none' && p.eprint && <span>{t('arXiv 있음', 'On arXiv')}</span>}
        {p.comments > 0 && <span className="pl-card-cm"><span className="ico">{Icon.comment}</span>{p.comments}</span>}
      </>}>
      {who && <span className="pl-card-sub" title={p.authors.join(', ')}>{who}</span>}
      <PaperChips paper={p} subjectName={ctx.subjectName} classify={classify} />
    </Card>
  )
}

/** 표지를 그리는 가장 작은 폭(--pl-cover-width): 좁은 카드에서 그린 표지가 카드가 넓어진 뒤 흐려지지 않게 */
const COVER = 112

/** 카드 표지: 이 맥에 PDF가 있으면 첫 쪽(화면에 들어올 때 그린다), 없으면 저널 · 연도. 클라우드의 PDF는 표지 때문에 받지 않는다 */
function PaperCover({ paper }: { paper: PaperRow }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    const el = canvas.current
    if (!el || paper.pdf.where !== 'local') return
    let cancelled = false
    // 일찍 끝나거나(카드가 사라짐·오류) 다 그린 뒤 모두 PDF 문서를 닫는다
    let task: { destroy: () => Promise<void> } | undefined
    const io = new IntersectionObserver(async (seen) => {
      if (!seen.some((s) => s.isIntersecting)) return
      io.disconnect()
      try {
        const pdfjs = await loadPdfjs()
        const loading = pdfjs.getDocument({ url: `${papersApi.pdfUrl(paper.key)}?peek=1` })
        task = loading
        const doc = await loading.promise
        const page = await doc.getPage(1)
        const vp0 = page.getViewport({ scale: 1 })
        const vp = page.getViewport({ scale: (Math.max(el.clientWidth, COVER) * window.devicePixelRatio) / vp0.width })
        el.width = vp.width; el.height = vp.height
        const g = el.getContext('2d')
        if (!g || cancelled) return
        await page.render({ canvasContext: g, viewport: vp, canvas: el }).promise
        if (!cancelled) setDrawn(true)
      } catch { /* 표지 없이 저널 · 연도로 */ } finally { void task?.destroy() }
    })
    io.observe(el)
    return () => { cancelled = true; io.disconnect(); void task?.destroy() }
  }, [paper.key, paper.pdf.where])
  return (
    <span className={`pl-cover${drawn ? ' drawn' : ''}`} aria-hidden>
      {paper.pdf.where === 'local' && <canvas ref={canvas} />}
      {!drawn && <span className={`pl-cover-text${paper.venue ? ' has-venue' : ''}`}><span className="ico">{Icon.papers}</span>{paper.venue && <span className="pl-cover-venue">{paper.venue}{paper.year ? ' ·' : ''}</span>}{paper.year ? ` ${paper.year}` : ''}</span>}
    </span>
  )
}
