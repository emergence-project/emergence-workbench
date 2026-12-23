// 작업물 탭의 형식별 보기 (명세 122): 표의 정렬 · 줄 찾기, 글의 목차 · 찾기, 그림의 배경, 웹 쪽의 다시 불러오기.
// 모두 보기만 바꾸고 파일은 그대로다. 막대 ⋯의 맨 위에 놓인다
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { outputsApi, type OutputRow } from './api'
import { t } from './i18n'
import { showSideToc, useNoteToc, useSideShown } from './noteScreen'
import { stampOf, viewOf } from './OutputBody'
import { parseTable, type RowView } from './outputTable'
import type { Find } from './outputText'
import type { MoreItem } from './parts/MoreMenu'
import { PdfFind } from './PdfNavPanels'
import { qk } from './queries'
import { useFindKey } from './useFindKey'

export type Backdrop = 'paper' | 'dark' | 'check'
/** 본문이 받는 보기 (OutputBody.tsx) */
export interface OutputLook {
  find: Find | null
  onFound(n: number): void
  sort?: RowView['sort']
  backdrop: Backdrop
  /** 웹 쪽을 다시 불러온 횟수 */
  round: number
  /** 목차를 알릴 이름 (앞에 있는 탭만) */
  toc?: string
}

const FINDS = new Set(['table', 'markdown', 'text'])
const OUTLINED = new Set(['md', 'tex'])

/** on: 형식별 보기를 쓸 수 있는지 (편집하는 동안과 그리지 못하는 파일에서는 끈다) */
export function useOutputLook(rid: string, o: OutputRow, { v, on, focused }: { v?: number; on: boolean; focused: boolean }) {
  const view = viewOf(o.ext), table = view === 'table', finds = on && FINDS.has(view)
  const [find, setFind] = useState<Find | null>(null)
  const [found, setFound] = useState(0)
  const [sort, setSort] = useState<RowView['sort']>()
  const [backdrop, setBackdrop] = useState<Backdrop>('paper')
  const [round, setRound] = useState(0)
  const pane = useRef<HTMLElement>(null)
  const owner = `output:${rid}/${o.id}`, side = useSideShown(), toc = useNoteToc()
  const heads = toc?.owner === owner && toc.sections.length > 1 ? toc : null
  const cols = useQuery({ queryKey: qk.outputText(rid, o.id, v ? `v${v}` : stampOf(o)), queryFn: () => outputsApi(rid).text(o.id, v), enabled: on && table, select: (text) => parseTable(text, o.ext, 1).rows[0] ?? [] }).data ?? []
  const open = () => setFind((f) => (f ? { ...f } : { q: '', i: 0 }))
  useFindKey(() => pane.current, finds, open)

  const items: MoreItem[] = !on ? [] : [
    ...(table && cols.length ? [
      { label: t('정렬', 'Sort'), ui: '작업물 표 정렬', onClick: () => undefined,
        select: { value: sort ? String(sort.c) : '', options: [{ value: '', label: t('파일 차례', 'File order') }, ...cols.map((name, c) => ({ value: String(c), label: name || t(`${c + 1}열`, `Column ${c + 1}`) }))], onChange: (x: string) => setSort(x === '' ? undefined : { c: Number(x), desc: sort?.desc ?? false }) } },
      { label: t('큰 것부터', 'Largest first'), ui: '작업물 표 큰 것부터', checked: !!sort?.desc, disabled: !sort, onClick: () => setSort((s) => s && { ...s, desc: !s.desc }) },
    ] : []),
    ...(OUTLINED.has(o.ext) ? [
      heads && !side
        ? { label: t('목차', 'Contents'), ui: '작업물 목차', onClick: () => undefined, select: { value: String(heads.current), options: heads.sections.map((s, i) => ({ value: String(i), label: `${s.level > 2 ? '\u2003' : ''}${s.title}` })), onChange: (x: string) => heads.jump(Number(x)) } }
        : { label: t('목차', 'Contents'), ui: '작업물 목차', disabled: !heads, desc: heads ? undefined : t('제목이 둘보다 적습니다', 'Fewer than two headings'), onClick: showSideToc },
    ] : []),
    ...(finds ? [{ label: table ? t('줄 찾기', 'Find rows') : t('찾기', 'Find'), ui: '작업물 찾기', note: '⌘F', onClick: open }] : []),
    ...(view === 'image' ? [{ label: t('배경', 'Background'), ui: '작업물 배경', onClick: () => undefined,
      select: { value: backdrop, options: [{ value: 'paper', label: t('흰 종이', 'White paper') }, { value: 'dark', label: t('어둡게', 'Dark') }, { value: 'check', label: t('바둑판', 'Checkerboard') }], onChange: (x: string) => setBackdrop(x === 'dark' || x === 'check' ? x : 'paper') } }] : []),
    ...(view === 'html' ? [{ label: t('다시 불러오기', 'Reload'), ui: '작업물 다시 불러오기', onClick: () => setRound((n) => n + 1) }] : []),
  ]
  const look: OutputLook = { find: finds ? find : null, onFound: setFound, sort, backdrop, round, toc: focused && on ? owner : undefined }
  const step = (d: 1 | -1) => setFind((f) => f && found ? { ...f, i: (f.i + d + found) % found } : f)
  const bar = finds && find && <PdfFind label={table ? t('줄 찾기', 'Find rows') : t('이 글에서 찾기', 'Find in this text')} query={find.q} onQuery={(q) => setFind({ q, i: 0 })}
    count={found} index={find.i} loading={false} onStep={table ? undefined : step} onClose={() => { setFind(null); pane.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }) }} />
  return { look, items, bar, pane }
}
