import { useRef, useState } from 'react'
import type { Memo } from './api'
import { t } from './i18n'
import { addMemoTag, memoTagFrom, memoTags, removeMemoTag, tagCounts } from './memoTitle'
import { row } from './parts/MoreMenu'
import { HeadPick } from './parts/PageHead'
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

/** 목록 위의 「태그」 고르기. 태그가 하나도 없으면 그리지 않는다 */
export function MemoTagPick({ memos, tag, onPick }: { memos: Memo[]; tag: string | undefined; onPick(tag: string | undefined): void }) {
  const tags = tagCounts(memos)
  if (!tags.length) return null
  const none = withTag(memos, NO_TAG).length
  return <div className="memo-filter">
    <HeadPick label={t('태그', 'Tag')} ui="메모 태그 고르기" value={tag === undefined ? 'all' : `#${tag}`} onChange={(e) => onPick(e.target.value === 'all' ? undefined : e.target.value.slice(1))}>
      <option value="all">{t('모두', 'All')} {memos.length}</option>
      {tags.map(([x, n]) => <option key={x} value={`#${x}`}>{x} {n}</option>)}
      {none > 0 && <option value="#">{t('태그 없음', 'No tag')} {none}</option>}
    </HeadPick>
  </div>
}

/** 한 번에 보이는 태그 수. 더 있으면 찾아서 고른다 */
const SHOWN = 12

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
