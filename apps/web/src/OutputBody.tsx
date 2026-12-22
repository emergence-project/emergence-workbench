// 작업물 본문을 전부 그린다 (12/22 「작업물 탭」). 가운데 탭(OutputTab.tsx)이 쓰고, 다음에 만들 「크게 보기」도 이 부품을 쓴다.
// 그림 · PDF · 표 · 글 · 웹 쪽. 앱이 그리지 못하는 형식은 그렇다고 적고 「기본 앱으로 열기」를 둔다
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { outputsApi, type OutputRow } from './api'
import { useOutputActions } from './outputActions'
import { bytes } from './outputsView'
import { numberCols, parseTable, TABLE_COLS } from './outputTable'
import { PdfView } from './PdfView'
import { qk } from './queries'
import { RepoFileBody } from './RepoFileTab'
import { t } from './i18n'
import { Button } from './parts/Button'
import { Empty, EmptyBox } from './parts/Empty'

export type OutputView = 'image' | 'pdf' | 'table' | 'markdown' | 'text' | 'html' | 'none'
const VIEW: Record<string, OutputView> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image',
  pdf: 'pdf', csv: 'table', tsv: 'table', md: 'markdown', html: 'html', htm: 'html',
  txt: 'text', tex: 'text', json: 'text', jsonl: 'text', bib: 'text', py: 'text', js: 'text', ts: 'text', log: 'text',
}
/** 형식(확장자)마다 그리는 법 */
export const viewOf = (ext: string): OutputView => VIEW[ext] ?? 'none'

/** 앱에서 읽는 크기의 끝: 표 · 글 · 웹 쪽은 전부 읽어야 그린다 */
export const READ_MAX = 20 * 1024 * 1024
/** 글은 앞 1MB만 그린다 (저장소 파일 보기와 같다) */
const TEXT_MAX = 1024 * 1024
const NO_BOXES: never[] = []
/** 판마다 다른 표: 같은 분에 새 판이 와도 다시 받는다 */
const stampOf = (o: OutputRow) => `${o.updated}.${o.versions.at(-1)?.n ?? 0}`

/** 작업물 하나의 지금 판. 감싸는 곳은 세로 flex 칸이어야 한다 (본문이 남은 높이를 채운다) */
export function OutputBody({ rid, o }: { rid: string; o: OutputRow }) {
  const view = viewOf(o.ext)
  const file = outputsApi(rid).fileUrl(o.id, undefined, stampOf(o))
  if (o.missing) return <Empty center>{t('파일이 작업물 폴더에 없습니다. 지웠거나 이름을 바꿨을 수 있습니다', 'The file is not in the output folder. It may have been deleted or renamed')}</Empty>
  if (view === 'none') return <NoPreview rid={rid} o={o} why={t('이 형식은 앱에서 미리 보지 못합니다.', 'The app cannot preview this format.')} />
  if (view === 'image') return <div className="ob-scroll ob-image"><img className={o.ext === 'svg' ? 'wide' : undefined} src={file} alt={o.name} /></div>
  if (view === 'pdf') return <PdfView url={file} highlight={NO_BOXES} onPick={() => undefined} remember={`output:${rid}/${o.id}`} />
  if (o.size > READ_MAX) return <NoPreview rid={rid} o={o} why={t(`파일이 커서(${bytes(o.size)}) 앱에서 미리 보지 않습니다.`, `The file is too large (${bytes(o.size)}) to preview in the app.`)} />
  if (view === 'html') return <WebPage src={outputsApi(rid).frameUrl(o.id, stampOf(o))} title={o.name} />
  return <TextBody rid={rid} o={o} view={view} />
}

function NoPreview({ rid, o, why }: { rid: string; o: OutputRow; why: string }) {
  const a = useOutputActions(rid)
  return <EmptyBox center className="ob-none" data-ui="작업물 미리보기 없음">
    <p>{why}</p>
    <Button data-ui="작업물 열기" onClick={() => void a.open(o)}>{t('기본 앱으로 열기', 'Open in the default app')}</Button>
  </EmptyBox>
}

/** 표 · 글: 지금 판의 글을 읽어 그린다 */
function TextBody({ rid, o, view }: { rid: string; o: OutputRow; view: 'table' | 'markdown' | 'text' }) {
  const q = useQuery({ queryKey: qk.outputText(rid, o.id, stampOf(o)), queryFn: () => outputsApi(rid).text(o.id) })
  if (q.error) return <Empty center>{q.error.message}</Empty>
  if (q.data === undefined) return <Empty center>{t('불러오는 중…', 'Loading…')}</Empty>
  if (view === 'table') return <TableSheet text={q.data} ext={o.ext} />
  const path = `${o.folder}${o.name}`
  return <div className="ob-scroll"><RepoFileBody rid={rid} data={{ asked: path, path, status: 'here', kind: view, text: q.data.slice(0, TEXT_MAX), ...(q.data.length > TEXT_MAX && { truncated: true }) }} /></div>
}

/** 표: 머리 행과 첫 열은 붙어 있고, 아래 얇은 줄에 줄 · 열 수를 적는다. 끝(TABLE_ROWS · TABLE_COLS)을 넘은 것은 뺀 수도 */
export function TableSheet({ text, ext }: { text: string; ext: string }) {
  const { rows, total, cols, num } = useMemo(() => {
    const p = parseTable(text, ext)
    return { ...p, num: numberCols(p.rows, Math.min(p.cols, TABLE_COLS)) }
  }, [text, ext])
  const [head, ...body] = rows
  if (!head) return <Empty center>{t('빈 표입니다', 'The table is empty')}</Empty>
  const cls = (c: number) => (num[c] ? 'num' : undefined)
  const moreRows = total - rows.length, moreCols = cols - num.length
  return <>
    <div className="ob-table" data-ui="작업물 표" tabIndex={0} role="region" aria-label={t('표', 'Table')}>
      <table>
        <thead><tr>{num.map((_, c) => <th key={c} scope="col" className={cls(c)}>{head[c] ?? ''}</th>)}</tr></thead>
        <tbody>{body.map((r, i) => <tr key={i}>{num.map((_, c) => c === 0 ? <th key={c} scope="row" className={cls(c)}>{r[c] ?? ''}</th> : <td key={c} className={cls(c)}>{r[c] ?? ''}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <p className="ob-count" data-ui="작업물 표 수">{t(`${(total - 1).toLocaleString()}줄 · ${cols}열`, `${(total - 1).toLocaleString()} rows · ${cols} columns`)}
      {moreRows > 0 && ` · ${t(`앞 ${body.length.toLocaleString()}줄만 보이고 ${moreRows.toLocaleString()}줄은 뺐습니다`, `showing the first ${body.length.toLocaleString()} rows, ${moreRows.toLocaleString()} left out`)}`}
      {moreCols > 0 && ` · ${t(`앞 ${num.length}열만 보이고 ${moreCols}열은 뺐습니다`, `showing the first ${num.length} columns, ${moreCols} left out`)}`}</p>
  </>
}

/**
 * 웹 쪽을 그리는 폭: 1440을 칸에 맞춰 줄이되 70%보다 작게는 줄이지 않는다(글이 읽히게, 좁은 칸은 그만큼 좁은 창으로 그린다).
 * 500 아래(폰 · 좁게 나눈 칸)는 줄이지 않고 그 폭 그대로: 쪽이 스스로 좁은 화면에 맞춘다
 */
export const pageWidth = (box: number): number => (box < 500 ? box : Math.max(box, Math.min(1440, Math.round(box / 0.7))))

/** 가둔 틀: sandbox는 allow-scripts 하나뿐이다 (출처 · 새 창 · 양식 · 맨 위 이동 없음). 나머지는 응답의 CSP가 막는다 (서버 outputFrame.ts) */
export function WebPage({ src, title }: { src: string; title: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => { if (el.clientWidth) setSize({ w: el.clientWidth, h: el.clientHeight }) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const w = size ? pageWidth(size.w) : 0
  const scale = size ? size.w / w : 1
  return <div className="ob-web" ref={box} data-ui="작업물 웹 쪽">
    <iframe title={title} src={src} sandbox="allow-scripts" referrerPolicy="no-referrer" style={size && scale !== 1 ? { width: w, height: size.h / scale, transform: `scale(${scale})` } : undefined} />
  </div>
}
