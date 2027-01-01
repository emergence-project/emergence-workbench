import { useLayoutEffect, useRef, useState } from 'react'
import type { Memo } from './api'
import { t } from './i18n'
import { addMemoTag, memoTagFrom, memoTags, removeMemoTag, tagCounts } from './memoTitle'
import { row } from './parts/MoreMenu'
import { PickChip } from './parts/PickChip'
import { Popover } from './parts/Popover'
import { TagButton } from './parts/Tag'

/** 메모의 태그로 골라 보고 붙이는 것 (1/1 사용자 결정). 태그는 글 속의 #말뿐이고 따로 저장하지 않는다 (memoTitle.ts) */

/** 목록에서 고른 것: 태그 이름, NO_TAG = 태그가 없는 메모, undefined = 모두 */
export const NO_TAG = ''

/** 지금 쓰는 태그가 아니면(마지막 메모에서 지웠으면) 모두로 친다 */
export function tagPicked(memos: readonly Memo[], tag: string | undefined): string | undefined {
  const tags = tagCounts(memos)
  return tags.length && (tag === NO_TAG || tags.some(([x]) => x === tag)) ? tag : undefined
}
export const withTag = (memos: Memo[], tag: string | undefined): Memo[] =>
  tag === undefined ? memos : memos.filter((m) => { const has = memoTags(m.text); return tag === NO_TAG ? !has.length : has.includes(tag) })

/** 한 번에 보이는 태그 수. 더 있으면 찾아서 고른다 */
const SHOWN = 12
/** 「+n ▾」의 폭 (세 자리 수까지) */
const MORE_WIDTH = 56

/**
 * 한 줄에 보일 것의 차례(widths의 번호): 앞에서부터 드는 만큼. 고른 것이 그 안에 없으면 맨 앞(모두) 바로 뒤로 당긴다.
 * rest = 재지 않은 나머지가 더 있다. 맨 앞과 그다음 하나는 좁아도 남긴다
 */
export function tagRow(widths: readonly number[], picked: number, room: number, gap: number, rest = false): number[] {
  const order = widths.map((_, i) => i)
  const fit = (list: number[]) => {
    const wide = (n: number) => list.slice(0, n).reduce((a, i) => a + widths[i]! + gap, 0)
    if (!rest && wide(list.length) - gap <= room) return list
    let n = list.length
    while (n > 2 && wide(n) + MORE_WIDTH > room) n--
    return list.slice(0, n)
  }
  const row = fit(order)
  return picked < 0 || row.includes(picked) ? row : fit([0, picked, ...order.filter((i) => i !== 0 && i !== picked)])
}

interface TagChoice { tag: string | undefined; name: string; n: number }
const sameTags = (a: readonly (string | undefined)[] | undefined, b: readonly (string | undefined)[]) => a?.length === b.length && b.every((x, i) => a[i] === x)

/** 달력과 목록 사이의 태그 띠: 많이 쓴 태그부터 한 줄에 드는 만큼, 나머지는 「+n」에서 찾아 고른다. 태그가 하나도 없으면 그리지 않는다 */
export function MemoTagPick({ memos, tag, onPick }: { memos: Memo[]; tag: string | undefined; onPick(tag: string | undefined): void }) {
  const line = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null)
  const [shown, setShown] = useState<(string | undefined)[]>()
  const [open, setOpen] = useState(false)
  const tags = tagCounts(memos), none = withTag(memos, NO_TAG).length
  const all: TagChoice[] = [{ tag: undefined, name: t('모두', 'All'), n: memos.length }, ...tags.map(([x, n]) => ({ tag: x, name: x, n })), ...(none ? [{ tag: NO_TAG, name: t('태그 없음', 'No tag'), n: none }] : [])]
  // 재는 것은 앞의 몇 개와 고른 것뿐: 태그가 수백 개여도 줄에 그리는 것은 늘지 않는다
  const near = all.filter((c, i) => i <= SHOWN || c.tag === tag)
  const key = JSON.stringify([near, all.length])

  // 폭은 글꼴과 창에 따라 달라 그린 뒤 잰다. 숨은 것도 재려고 잠깐 보이게 했다가 되돌린다 (ProjectFields.tsx와 같다)
  useLayoutEffect(() => {
    const el = line.current
    if (!el) return
    const chips = near.map((_, i) => el.querySelector<HTMLElement>(`:scope > [data-at="${i}"]`)!)
    const fit = () => {
      const was = chips.map((x) => x.hidden)
      for (const x of chips) x.hidden = false
      const widths = chips.map((x) => x.offsetWidth)
      chips.forEach((x, i) => { x.hidden = was[i]! })
      const css = getComputedStyle(el), room = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
      const next = tagRow(widths, near.findIndex((c) => c.tag === tag), room, parseFloat(css.columnGap) || 0, all.length > near.length).map((i) => near[i]!.tag)
      setShown((prev) => sameTags(prev, next) ? prev : next)
    }
    fit()
    const ro = new ResizeObserver(fit)
    for (const x of [el, ...chips]) ro.observe(x) // 글꼴이 늦게 오면 알약의 폭이 바뀐다
    return () => ro.disconnect()
  }, [key, tag]) // eslint-disable-line react-hooks/exhaustive-deps -- key가 near와 수를 글로 담는다: 그릴 때마다 새 배열이라 그대로 넣으면 늘 다시 잰다

  if (!tags.length) return null
  const seen = shown ? shown.flatMap((x) => near.filter((c) => c.tag === x)) : near
  const rest = all.filter((c) => !seen.includes(c))
  const chip = (c: TagChoice, hidden: boolean) => <PickChip small key={`#${c.tag ?? ' '}`} data-at={near.indexOf(c)} hidden={hidden} on={c.tag === tag} title={c.name} onClick={() => onPick(c.tag === tag ? undefined : c.tag)}>
    {c.name}{c.tag !== undefined && ` ${c.n}`}</PickChip>
  return <div className="memo-filter" ref={line} role="group" aria-label={t('태그로 골라 보기', 'Filter by tag')} data-ui="메모 태그 고르기">
    {/* 한 배열로 그린다: 둘로 나누면 숨길 때 요소가 새로 만들어져 재던 것을 놓친다 */}
    {[...seen, ...near.filter((c) => !seen.includes(c))].map((c) => chip(c, !seen.includes(c)))}
    {rest.length > 0 && <PickChip small caret ref={more} className={open ? 'on' : ''} data-ui="나머지 메모 태그" aria-haspopup="menu" aria-expanded={open} aria-label={t(`나머지 태그 ${rest.length}개`, `${rest.length} more tags`)} onClick={() => setOpen(!open)}>+{rest.length}</PickChip>}
    {open && rest.length > 0 && <Popover anchor={more} follow onClose={() => setOpen(false)} className="more-menu-pop pop-menu nb-menu" role="menu" data-ui="나머지 메모 태그 항목">
      <RestTags rest={rest} onPick={(x) => { setOpen(false); onPick(x) }} /></Popover>}
  </div>
}

/** 「+n」 메뉴: 한 줄에 들지 않은 태그를 찾아서 고른다 */
export function RestTags({ rest, onPick }: { rest: readonly TagChoice[]; onPick(tag: string | undefined): void }) {
  const [find, setFind] = useState('')
  const q = find.trim().replace(/^#/, '').toLowerCase()
  const hits = rest.filter((c) => c.name.toLowerCase().includes(q))
  const finds = t('태그 찾기', 'Find a tag')
  return <>
    {/* 부품 예외: 고르기 상자와 같은 모양의 찾기 입력란 (아래 「+ 태그」 메뉴와 같음) */}
    <input className="rs-select nb-tag-input" autoFocus value={find} aria-label={finds} placeholder={finds} onChange={(e) => setFind(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (q && hits[0]) onPick(hits[0].tag) } }} />
    {/* 목록만 굴린다: 메뉴가 길면 위로 열려 달력을 가린다 */}
    <div className="memo-rest" role="group" aria-label={t('태그', 'Tag')}>
      {hits.map((c) => row({ id: `#${c.tag}`, label: c.name, note: String(c.n), radio: { group: t('태그', 'Tag') }, checked: false, onClick: () => onPick(c.tag) }, () => {}, true))}
    </div>
    {!hits.length && <p className="kh-hint">{t('맞는 태그가 없습니다', 'No matching tags')}</p>}
  </>
}

/** 「+ 태그」: 전에 쓴 태그에서 고르거나 새로 적는다. 고른 태그는 메모 첫 줄에 #말로 들어간다 */
export function AddMemoTag({ text, all, busy, onText }: { text: string; all: readonly Memo[]; busy: boolean; onText(text: string): void }) {
  const box = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  return <span ref={box}>
    <TagButton label line data-ui="메모 태그 더하기" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>+ {t('태그', 'Tag')}</TagButton>
    {open && <Popover anchor={box} follow align="start" onClose={() => setOpen(false)} className="more-menu-pop pop-menu nb-menu" role="menu" data-ui="메모 태그 항목">
      <MemoTagMenu {...{ text, all, busy, onText }} /></Popover>}
  </span>
}

export function MemoTagMenu({ text, all, busy, onText }: { text: string; all: readonly Memo[]; busy: boolean; onText(text: string): void }) {
  const [draft, setDraft] = useState('')
  const on = memoTags(text), name = memoTagFrom(draft)
  const q = (name ?? draft.trim()).toLowerCase()
  const counts = tagCounts(all)
  const hits = counts.filter(([x]) => x.toLowerCase().includes(q)), shown = hits.slice(0, SHOWN)
  const add = (x: string) => { if (busy) return; setDraft(''); if (!on.includes(x)) onText(addMemoTag(text, x)) }
  const finds = t('태그 찾기나 새 태그', 'Find or add a tag')
  return <>
    {/* 부품 예외: 고르기 상자와 같은 모양의 찾기 입력란 (블록의 태그와 같음, BlockMenu.tsx) */}
    <input className="rs-select nb-tag-input" autoFocus value={draft} aria-label={finds} placeholder={finds} onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (name) add(name) } }} />
    {shown.map(([x, n]) => row({ label: x, note: String(n), checked: on.includes(x), disabled: busy, onClick: () => onText(on.includes(x) ? removeMemoTag(text, x) : addMemoTag(text, x)) }, () => {}, true))}
    {name && !counts.some(([x]) => x === name) && row({ label: t(`「${name}」 새로 만들기`, `Create “${name}”`), disabled: busy, onClick: () => add(name) }, () => {}, true)}
    {draft.trim() && !name && <p className="kh-hint">{t('태그는 글자로 시작합니다. 글자, 숫자, -, _, /만 쓸 수 있습니다', 'A tag starts with a letter. Use letters, numbers, -, _ and / only')}</p>}
    {hits.length > shown.length && <p className="kh-hint">{t(`${hits.length - shown.length}개 더 있음. 찾아서 고르세요`, `${hits.length - shown.length} more. Search to find them`)}</p>}
  </>
}
