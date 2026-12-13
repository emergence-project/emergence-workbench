import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../icons'
import { t } from '../i18n'
import { useDismiss } from '../useDismiss'
import { createPortal } from 'react-dom'
import { menuPlace, type Anchor, type MenuPlace } from '../menuPlace'
import { Select } from './Select'
import { IconButton } from './Button'

export interface MoreItem {
  label: string
  /** 이름이 같은 항목이 있을 수 있는 메뉴(대화 제목)의 열쇠. 없으면 이름 */
  id?: string
  /** 체크 항목(필터 메뉴): 켜짐 · 꺼짐을 앞에 보이고, 눌러도 메뉴가 닫히지 않는다 */
  checked?: boolean
  /**
   * 하나만 고르는 묶음(정렬 · 기간)의 항목: checked로 고른 것을 보이고, 고르면 메뉴를 닫는다.
   * 잇달아 놓인 같은 묶음은 이름(group)을 가진 한 무리로 읽힌다(보이는 모양은 그대로). ui = 그 무리의 부위 이름 (11/30, #802 검토)
   */
  radio?: { group: string; ui?: string }
  /** 이름 앞 작은 그림 (검토자 메뉴의 에이전트 로고 등, 11/30) */
  lead?: ReactNode
  /** 항목 오른쪽의 옅은 글 (수 등) */
  note?: string
  /** 가리키면 보이는 설명 (title). 메뉴에 글을 더 늘리지 않고 뜻을 알릴 때 (12/13 수정 기록의 되돌리기) */
  tip?: string
  /** 이름 바로 뒤의 한 줄 설명 (팝업 메뉴의 고르기: 피드백 답 종류, 12/2) */
  desc?: string
  /** 이 항목 위에 구분선 */
  divider?: boolean
  /** 바로 앞 체크 항목에 딸린 항목 (넓은 기록 화면 필터의 지시 › 종결 조건 있음, 11/30): 들여 쓴다 */
  sub?: boolean
  danger?: boolean
  disabled?: boolean
  ui?: string
  /** 고르기 상자 줄 (넓은 기록 화면 필터의 「곳」): 이름 옆에 고르기 상자. 고르면 메뉴는 열린 채로 둔다 */
  select?: { value: string; options: { value: string; label: string; group?: string }[]; onChange(value: string): void }
  onClick(): void
}

function SelectRow({ it }: { it: MoreItem & { select: NonNullable<MoreItem['select']> } }) {
  const groups: { group?: string; options: { value: string; label: string }[] }[] = []
  for (const o of it.select.options) {
    const last = groups.at(-1)
    if (last && last.group === o.group) last.options.push(o)
    else groups.push({ group: o.group, options: [o] })
  }
  const option = (o: { value: string; label: string }) => <option key={o.value} value={o.value}>{o.label}</option>
  return <label className={`more-menu-select${it.divider ? ' divided' : ''}`} data-ui={it.ui}>
    <span className="more-menu-label">{it.label}</span>
    <Select mini value={it.select.value} aria-label={it.label} onChange={(e) => it.select.onChange(e.target.value)}>
      {groups.map((g, i) => g.group ? <optgroup key={`${g.group}-${i}`} label={g.group}>{g.options.map(option)}</optgroup> : g.options.map(option))}
    </Select>
  </label>
}

/** 팝업 메뉴(pop)의 고름 표시: 하나 고르기는 동그라미, 체크 항목은 네모 (12/2 피드백 시안) */
const popMark = (it: MoreItem) => it.radio
  ? <span className={`pop-menu-radio${it.checked ? ' on' : ''}`} aria-hidden />
  : <span className={`pop-menu-box${it.checked ? ' on' : ''}`} aria-hidden>{it.checked ? Icon.check : null}</span>

/** 메뉴의 한 줄 */
function row(it: MoreItem, close: () => void, pop: boolean): ReactNode {
  if (it.select) return <SelectRow key={it.label} it={{ ...it, select: it.select }} />
  const role = it.radio ? 'menuitemradio' : it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'
  return <button key={it.id ?? it.label} type="button" role={role} aria-checked={it.checked} data-ui={it.ui} title={it.tip} disabled={it.disabled}
    className={`${it.divider ? 'divided' : ''}${it.danger ? ' danger' : ''}${it.sub ? ' sub' : ''}${pop && it.checked ? ' on' : ''}`} onClick={() => { if (it.checked === undefined || it.radio) close(); it.onClick() }}>
    {it.checked !== undefined && (pop ? popMark(it) : <span className="more-menu-check" aria-hidden>{it.checked ? Icon.check : null}</span>)}
    {it.lead && <span className="more-menu-lead" aria-hidden>{it.lead}</span>}<span className="more-menu-label">{it.label}</span>{it.desc && <span className="pop-menu-desc">{it.desc}</span>}{it.note && <span className="more-menu-note">{it.note}</span>}
  </button>
}

/** 잇달아 놓인 같은 하나 고르기 묶음을 한 무리로 */
export function runs(items: readonly MoreItem[]): { radio?: MoreItem['radio']; items: MoreItem[] }[] {
  const out: { radio?: MoreItem['radio']; items: MoreItem[] }[] = []
  for (const it of items) {
    const last = out.at(-1)
    if (last && it.radio && last.radio?.group === it.radio.group) last.items.push(it)
    else out.push({ radio: it.radio, items: [it] })
  }
  return out
}

/** 메뉴가 들어갈 창 크기. 폰에서는 넘친 메뉴가 innerWidth를 넓히니 문서 폭으로 잰다 (tipPlace.ts와 같이) */
const viewSize = () => ({ width: Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth), height: window.innerHeight })

/**
 * 버튼 하나와 그 아래 메뉴 (11/28 「카드의 그 밖의 행동은 ⋯ 안」, 둘째 줄의 필터 · 정렬).
 * 메뉴는 창 기준 자리에 띄워 좁은 사이드바 · 스크롤 칸에 잘리지 않고, 그린 뒤 잰 크기로 창 안에 자리를 잡는다(menuPlace.ts, 12/2):
 * 창 끝을 넘으면 안으로 밀고, 아래에 자리가 없으면 위로 열고, 둘 다 모자라면 안에서 굴린다.
 */
export function MoreMenu({ items, icon = Icon.more, tip = t('더 보기', 'More'), ui = '더 보기 메뉴', small = false, on = false, disabled = false, align = 'end', pop = false, chip, title, up = false }: {
  items: MoreItem[]; icon?: ReactNode; tip?: string; ui?: string; small?: boolean
  /** 메뉴가 닫혀 있어도 불을 켠다 (필터가 걸려 있을 때) */
  on?: boolean; disabled?: boolean
  /** 메뉴를 버튼의 어느 끝에 맞출지: end(오른쪽 끝, 처음 값) · start(왼쪽 끝: 머리줄 왼쪽 구역의 버튼이 레일 쪽으로 넘치지 않게, 11/30) */
  align?: 'start' | 'end'
  /**
   * 팝업 메뉴 모양 (12/2 피드백 시안, 디자인 문서 3절 「팝업 메뉴」): 둥근 카드 · 옅은 그림자 · 넉넉한 줄 · 오른쪽 회색 수,
   * 체크 항목은 네모, 하나 고르기는 동그라미. 끄면(처음 값) 지금까지의 메뉴 모양 그대로
   */
  pop?: boolean
  /** 아이콘 대신 글자 단추(알약 칩): 그 안의 글과 끝의 ▾ (피드백 머리줄의 차례 칩 · 입력란의 답 종류) */
  chip?: { label: ReactNode; className?: string }
  /** 메뉴 맨 위 옅은 머리말 */
  title?: string
  /** 늘 위로 연다 (입력란 아래 줄의 고르기) */
  up?: boolean
}) {
  const [at, setAt] = useState<MenuPlace | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const menuEl = useRef<HTMLDivElement>(null)
  const anchor = useRef<Anchor | null>(null)
  const fitted = useRef(false)
  const close = () => setAt(null)
  // 처음 그린 메뉴(창 왼쪽 위, 폭을 다 쓸 수 있는 자리)를 재어 창 안의 자리로 옮긴다. 그리기 전에 끝나 옮겨 가는 것이 보이지 않는다
  useLayoutEffect(() => {
    const m = menuEl.current
    if (!at || !m || !anchor.current || fitted.current) return
    fitted.current = true
    setAt(menuPlace(anchor.current, { width: m.offsetWidth, height: m.scrollHeight }, viewSize(), { align, up }))
  }, [at, align, up])
  useDismiss(at !== null, box, close, menuEl)
  useEffect(() => {
    if (!at) return
    // 목록이 굴러 버튼이 움직이면 버튼과 메뉴가 어긋나니 닫는다. 버튼이 그대로면(고른 값으로 아래 목록만 줄어든 때 등) 열어 둔다
    const start = box.current?.getBoundingClientRect()
    const scroll = (e: Event) => {
      if (e.target instanceof Node && box.current?.contains(e.target)) return
      const now = box.current?.getBoundingClientRect()
      if (!start || !now || Math.abs(now.top - start.top) > 1 || Math.abs(now.left - start.left) > 1) close()
    }
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    return () => { document.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', close) }
  }, [at])
  const toggle = () => {
    if (at) return close()
    anchor.current = box.current!.getBoundingClientRect()
    fitted.current = false
    setAt({ left: 0, top: 0 })
  }
  return <span className="more-menu" ref={box}>
    {chip
      ? <button type="button" className={`pop-chip${chip.className ? ` ${chip.className}` : ''}${at || on ? ' on' : ''}`} data-ui={ui} title={tip} aria-label={tip} aria-haspopup="menu" aria-expanded={at !== null} disabled={disabled} onClick={toggle}>{chip.label}<span className="pop-chip-caret" aria-hidden>{Icon.caret}</span></button>
      : <IconButton type="button" sm={small} on={!!at || on} className="tip-end" data-ui={ui} data-tip={tip} aria-label={tip} aria-haspopup="menu" aria-expanded={at !== null} disabled={disabled} onClick={toggle}>{icon}</IconButton>}
    {/* 메뉴는 body에 띄운다 (12/14 피드백 23:49): 맥 앱(WKWebView)은 sticky 머리줄 안의 fixed 메뉴를 사이드바 폭으로 잘라, 긴 이름이 든 메뉴의 왼쪽이 레일 밑에 가렸다 */}
    {at && createPortal(<div className={`menu more-menu-pop${pop ? ' pop-menu' : ''}`} role="menu" data-ui="더 보기 항목" ref={menuEl} style={{ ...at, overflowY: at.maxHeight === undefined ? undefined : 'auto' }}>
      {title && <div className="pop-menu-title">{title}</div>}
      {runs(items).map((run) => run.radio
        ? <div key={`group:${run.radio.group}`} role="group" aria-label={run.radio.group} data-ui={run.radio.ui}>{run.items.map((it) => row(it, close, pop))}</div>
        : run.items.map((it) => row(it, close, pop)))}
    </div>, document.body)}
  </span>
}
