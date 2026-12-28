// 라이브러리 첫 화면(지식 · 논문 · 그림) 위젯이 같이 쓰는 조각: 칸에 맞추기, 점검 · 통계 줄, 작은 줄 목록. 격자는 parts/WidgetGrid.tsx, 위젯 목록은 libraryLayouts.ts
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import type { WidgetPeriod } from '@rw/core'
import { periodStart } from './topicNotes'
import { fitClass, MoreToggle, PERIOD_LABEL } from './parts/WidgetGrid'
import { Empty } from './parts/Empty'
import { TextButton } from './parts/Button'
import { WidgetBox } from './parts/WidgetBox'
import { t } from './i18n'

/** 기간 안의 것인가 (오늘 0시 · 이번 주 월요일 · 이번 달 1일부터). 때를 모르면 전체에서만 */
export const inPeriod = (ms: number | undefined, period: WidgetPeriod) => period === 'all' || (ms !== undefined && ms >= periodStart(period))
/** 제목 옆에 옅게: 고른 기간 (전체면 없음) */
export const periodNote = (period: WidgetPeriod) => (period === 'all' ? undefined : PERIOD_LABEL[period])

/** useFit의 답: 목록 상자(ref, class는 cls), 보일 수 n, 머리줄에 둘 「n개 더 보기 ▾ · 접기 ▴」(toggle) */
export interface Fit { ref(el: HTMLDivElement | null): void; n: number; cls: string; toggle: ReactNode }

/**
 * 위젯 칸에 다 들어가는 항목 수 (12/6): 모두 그린 뒤, 위젯 아래 끝을 넘는 첫 항목부터 뺀다. 격자 · 줄 목록 모두 앞에서부터 채우므로 한 번에 센다.
 * lead는 항목 앞의 다른 칸(만들기 카드) 수, 목록 뒤의 글은 남긴다. 접은 화면(2칸 · 폰)에서는 위젯이 내용 높이라 아래 끝 대신 위젯의 최대 높이로 잰다.
 * 못 보인 것은 머리줄의 toggle로 펴 목록 상자 안에서 내린다 (12/6 사용자 결정 「더 보기로 통일」). 펼쳐도 넘치지 않으면 접고, 접을 때는 안의 스크롤을 맨 위로 돌린다.
 * 목록 상자가 늦게 그려져도(자료가 온 뒤) 새로 그려져도(카드 ↔ 목록) 다시 재고 지켜보도록 ref는 함수다
 */
export function useFit(total: number, key: string, lead = 0, ui?: string): Fit {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState(0)
  const [open, setOpen] = useState(false)
  const full = `${key}|${total}|${size}|${open}`
  const [fit, setFit] = useState({ key: '', n: total })
  if (fit.key !== full) setFit({ key: full, n: total })
  const n = fit.key === full ? fit.n : total
  // 그린 뒤 항목 높이가 바뀌면(미리보기가 늦게 읽힘) 다시 잰다. 줄이기만 하므로 되풀이되지 않는다
  const [tick, setTick] = useState(0)
  useLayoutEffect(() => {
    const body = el?.closest('.wg-body')
    if (!el || !body) return
    if (open) {
      // 펼쳐도 넘치지 않으면(목록이 줄었음) 접는다: 숨긴 것이 없는데 「접기」만 남지 않게
      if (el.scrollHeight <= el.clientHeight + 1) setOpen(false)
      return
    }
    // 접은 상자는 맨 위부터 보인다
    el.scrollTop = 0
    const cap = parseFloat(getComputedStyle(body).maxHeight)
    const box = body.getBoundingClientRect()
    // 목록 뒤의 글(출처 한 줄 등)은 보이게 그만큼 남긴다
    let after = 0
    // 위젯 틀(.wg-box)의 아래 선도 목록 자리가 아니다
    if (el.parentElement?.matches('.wg-box')) after += parseFloat(getComputedStyle(el.parentElement).borderBottomWidth || '0')
    for (let sib = el.nextElementSibling; sib; sib = sib.nextElementSibling) after += sib.getBoundingClientRect().height + parseFloat(getComputedStyle(sib).marginTop || '0')
    const bottom = box.top + (Number.isFinite(cap) ? cap : box.height) - after + 0.5
    // 보이지 않는 칸(파일 고르기 input 등)은 세지 않는다
    const kids = [...el.children].filter((k) => k.getClientRects().length > 0)
    const over = kids.findIndex((k) => k.getBoundingClientRect().bottom > bottom)
    if (over >= 0) setFit({ key: full, n: Math.max(0, Math.min(n, over - lead)) })
  }, [el, full, n, lead, tick, open])
  useEffect(() => {
    const body = el?.closest('.wg-body')
    if (!el || !body || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const cap = parseFloat(getComputedStyle(body).maxHeight)
      setSize(body.clientWidth * 10000 + (Number.isFinite(cap) ? cap : body.clientHeight))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(body)
    const grow = new ResizeObserver(() => setTick((x) => x + 1))
    grow.observe(el)
    return () => { ro.disconnect(); grow.disconnect() }
  }, [el])
  const toggle = <MoreToggle more={total - n} open={open} ui={ui} onToggle={() => setOpen((v) => !v)} />
  return { ref: setEl, n, cls: fitClass(open), toggle }
}

/** 점검 · 통계 한 줄. turn이면 수가 주황 알약(사용자 차례), 아니면 옅은 수이고 0이면 흐리게 */
export interface StatRow {
  key: string; label: string; text: string; tip: string; count: number; go(): void
  /** 있으면 줄을 눌러 그 자리에서 펼친다(go 대신). 목록 화면이 없는 것 (명세 54 · B 읽지 않은 파일) */
  detail?: ReactNode
}

/** 점검 · 통계 위젯: 제목(사용자 차례가 있으면 주황 점), 제목 옆 옅은 글, 줄 목록. 칸에 들어가는 줄만 */
export function StatWidget({ ui, rowUi, title, tip, note, rows, turn, empty }: {
  ui: string; rowUi: string; title: string; tip?: string; note?: string
  /** null이면 읽는 중 */
  rows: StatRow[] | null
  /** 점검: 0인 줄은 숨기고 수는 주황 알약 */
  turn?: boolean
  empty?: string
}) {
  const shown = (rows ?? []).filter((r) => !turn || r.count > 0)
  const [opened, setOpened] = useState<string | null>(null)
  const fit = useFit(shown.length, `${shown.map((r) => `${r.key}${r.count}`).join(' ')}|${opened ?? ''}`)
  return (
    <section className="kh-sec" data-ui={ui}>
      <h2 className="kh-h" title={tip}>{turn && shown.length > 0 && <span className="turn-dot kh-dot" aria-hidden />}{title}{note && <span className="kh-h-n">{note}</span>}<span className="sp" />{fit.toggle}</h2>
      {rows && shown.length === 0 && empty && <Empty className="kh-empty">{empty}</Empty>}
      <div ref={fit.ref} className={`kh-rows ${fit.cls}`}>
        {shown.slice(0, fit.n).map((c) => {
          const row = (onClick: () => void, open?: boolean) => (
            <button key={c.key} className={`kh-stat${open ? ' on' : ''}`} data-ui={rowUi} data-ui-item={c.label} title={c.tip} disabled={!turn && c.count === 0} onClick={onClick} {...(open !== undefined && { 'aria-expanded': open })}>
              <span className="kh-stat-name">{c.text}</span><span className={turn ? 'rail-count' : 'kh-count'}>{c.count}</span>
            </button>
          )
          if (!c.detail) return row(c.go)
          // 펼치는 줄은 줄과 펼친 글을 한 칸으로 묶는다: useFit이 칸 하나를 줄 하나로 센다
          const open = opened === c.key
          return (
            <div key={c.key} className="kh-stat-fold">
              {row(() => setOpened(open ? null : c.key), open)}
              {open && <div className="kh-stat-detail" data-ui="점검 줄 펼침">{c.detail}</div>}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 작은 줄 목록 위젯 한 줄: 이름 · 옅은 설명 · 오른쪽 수 */
export interface ListRow { key: string; title: ReactNode; item: string; sub?: string; end?: ReactNode; tip?: string; go(): void }

/**
 * 더할 수 있는 작은 위젯 (분류 · 지도 미리 보기 · 프로젝트별 논문 · 쓰는 노트 없는 그림): 제목과 수, 칸에 들어가는 줄, 제목 줄 오른쪽 「모두 보기 ›」.
 * 이미 받아 둔 자료로만 그린다
 */
export function ListWidget({ ui, rowUi, title, note, rows, empty, onAll, allUi, allTip, boxed }: {
  ui: string; rowUi: string; title: string; note?: string
  /** null이면 읽는 중 */
  rows: ListRow[] | null
  /** 없으면 제목은 글로만 두고 「모두 보기」를 그리지 않는다 (모아 보는 화면이 없는 위젯, 12/8) */
  empty: string; onAll?: () => void; allUi?: string; allTip?: string
  /** 홈의 위젯 틀(WidgetBox)로 그린다 (12/28): 제목이 「›」로 넓은 화면을 열고 「모두 보기」는 없다. 라이브러리 첫 화면은 아직 틀 없이 */
  boxed?: boolean
}) {
  const list = rows ?? []
  const fit = useFit(list.length, list.map((r) => r.key).join(' '))
  const body = (
    <>
      {!rows && <Empty className="kh-empty">{t('읽는 중…', 'Loading…')}</Empty>}
      {rows && list.length === 0 && <Empty className="kh-empty">{empty}</Empty>}
      <div ref={fit.ref} className={`kh-rows ${fit.cls}`}>
        {list.slice(0, fit.n).map((r) => (
          <button key={r.key} className="kh-stat lw-row" data-ui={rowUi} data-ui-item={r.item} title={r.tip} onClick={r.go}>
            <span className="lw-text"><span className="kh-stat-name">{r.title}</span>{r.sub && <span className="kh-subject">{r.sub}</span>}</span>
            {r.end !== undefined && <span className="kh-count">{r.end}</span>}
          </button>
        ))}
      </div>
    </>
  )
  if (boxed) return <WidgetBox ui={ui} title={title} note={note} onOpen={onAll} openTip={allTip} more={fit.toggle}>{body}</WidgetBox>
  return (
    <section className="kh-sec" data-ui={ui}>
      <h2 className="kh-h">
        {onAll ? <TextButton inherit className="lh-h-link" onClick={onAll}>{title}</TextButton> : title}{note && <span className="kh-h-n">{note}</span>}
        <span className="sp" />{fit.toggle}{onAll && <TextButton sm data-ui={allUi} onClick={onAll}>{t('모두 보기 ›', 'See all ›')}</TextButton>}
      </h2>
      {body}
    </section>
  )
}
