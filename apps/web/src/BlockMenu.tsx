import { BLOCK_KINDS, blockKindName, editNoteBlock, isTagName, toggleBlockRef, type BlockPatch, type NoteBlock, parseNoteBlocks } from '@rw/core'
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton } from './parts/Button'
import { row, type MoreItem } from './parts/MoreMenu'
import { Popover } from './parts/Popover'
import { PaintDots } from './RecordMenus'

/** 노트의 글을 고치는 함수를 넘겨 저장한다. 그 사이 블록이 바뀌었으면 함수가 null을 준다 */
export type EditBlocks = (change: (src: string) => string | null) => void
export type BlockPage = 'main' | 'kind' | 'tags' | 'refs'

/** 메뉴를 연 뒤 그 블록이 바깥에서 바뀌었을 때 */
export const BLOCK_CHANGED = () => t('그 사이 블록이 바뀌어 고치지 않았습니다. 다시 해 주세요.', 'Not changed: the block changed meanwhile. Try again.')

/** 적은 글을 태그 이름으로: 빈칸은 - 로. 쓸 수 없는 글자가 있으면 null */
export function tagFrom(text: string): string | null {
  const name = text.trim().replace(/^#/, '').trim().replace(/\s+/g, '-')
  return isTagName(name) ? name : null
}

const patch = (blocks: NoteBlock[], n: number, edit: EditBlocks, p: BlockPatch) => edit((src) => editNoteBlock(src, n, blocks[n]!, p))

/** 이 블록의 태그(켜짐)와 노트의 다른 블록이 쓰는 태그(꺼짐) */
export function tagItems(blocks: NoteBlock[], n: number, edit: EditBlocks): MoreItem[] {
  const { tags } = blocks[n]!
  return [...new Set([...tags, ...blocks.flatMap((b) => b.tags)])].map((x) => ({
    label: x, checked: tags.includes(x),
    onClick: () => patch(blocks, n, edit, { tags: tags.includes(x) ? tags.filter((y) => y !== x) : [...tags, x] }),
  }))
}

/** 이 노트의 다른 블록, 그리고 다른 노트(나 지금은 없는 블록)를 가리키는 지금 참조 */
export function refItems(blocks: NoteBlock[], n: number, edit: EditBlocks, canLabel: boolean): MoreItem[] {
  const { refs } = blocks[n]!
  const here = new Set(blocks.flatMap((b) => (b.label ? [`#^${b.label}`] : [])))
  return [
    ...blocks.flatMap((b, m): MoreItem[] => (m === n ? [] : [{
      id: String(m), label: b.title || b.body.split('\n')[0]!.slice(0, 40) || blockKindName(b.kind), note: blockKindName(b.kind), checked: !!b.label && refs.includes(`#^${b.label}`),
      ...(!canLabel && !b.label && { disabled: true, tip: t('이 블록은 아직 참조할 수 없습니다', 'This block cannot be referenced yet') }),
      onClick: () => edit((src) => toggleBlockRef(src, n, blocks[n]!, m)),
    }])),
    ...refs.filter((r) => !here.has(r)).map((r): MoreItem => ({
      id: r, label: r.split('#')[0] || r, note: r.includes('#^') && !r.startsWith('#') ? t('다른 노트', 'Other note') : t('찾을 수 없음', 'Not found'), checked: true,
      onClick: () => patch(blocks, n, edit, { refs: refs.filter((x) => x !== r) }),
    })),
  ]
}

interface BodyProps { blocks: NoteBlock[]; n: number; page: BlockPage; setPage(p: BlockPage): void; close(): void; edit: EditBlocks; canLabel: boolean }

export function BlockMenuBody({ blocks, n, page, setPage, close, edit, canLabel }: BodyProps) {
  const b = blocks[n]!
  const [draft, setDraft] = useState('')
  const open = (to: BlockPage, label: string, note: string) => <button key={to} type="button" role="menuitem" aria-haspopup="menu" onClick={() => setPage(to)}>
    <span className="more-menu-label">{label}</span><span className="more-menu-note">{note} ›</span>
  </button>
  if (page === 'main') return <>
    {open('kind', t('종류', 'Kind'), blockKindName(b.kind))}
    {open('tags', t('태그', 'Tags'), b.tags.length ? String(b.tags.length) : '')}
    {open('refs', t('참조', 'References'), b.refs.length ? String(b.refs.length) : '')}
    <div className="nb-paint"><span className="more-menu-label">{t('하이라이트', 'Highlight')}</span>
      <PaintDots color={b.color ?? null} onClear={() => patch(blocks, n, edit, { color: null })} onChange={(color) => patch(blocks, n, edit, { color })} /></div>
  </>
  const names = { kind: t('종류', 'Kind'), tags: t('태그', 'Tags'), refs: t('참조', 'References') }
  const items = page === 'kind'
    ? BLOCK_KINDS.map((k): MoreItem => ({ label: blockKindName(k), checked: b.kind === k, radio: { group: names.kind }, onClick: () => { if (k !== b.kind) patch(blocks, n, edit, { kind: k }) } }))
    : page === 'tags' ? tagItems(blocks, n, edit) : refItems(blocks, n, edit, canLabel)
  const name = tagFrom(draft)
  const shown = page === 'tags' && draft.trim() ? items.filter((x) => x.label.toLowerCase().includes((name ?? draft).toLowerCase())) : items
  const add = () => { if (name && !b.tags.includes(name)) patch(blocks, n, edit, { tags: [...b.tags, name] }); if (name) setDraft('') }
  return <>
    <button type="button" className="nb-back" role="menuitem" onClick={() => setPage('main')}><span className="more-menu-lead" aria-hidden>{Icon.back}</span><span className="more-menu-label">{names[page]}</span></button>
    {/* 부품 예외: 고르기 상자와 같은 모양의 찾기 입력란 (분류 고르기와 같음) */}
    {page === 'tags' && <input className="rs-select nb-tag-input" autoFocus value={draft} aria-label={t('태그 찾기나 새 태그', 'Find or add a tag')} placeholder={t('태그 찾기나 새 태그', 'Find or add a tag')}
      onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } }} />}
    {shown.map((it) => row(it, close, true))}
    {page === 'tags' && name && !items.some((x) => x.label === name) && row({ label: t(`「${name}」 새로 만들기`, `Create “${name}”`), onClick: add }, () => {}, true)}
    {page === 'tags' && draft.trim() && !name && <p className="kh-hint">{t('글자, 숫자, -, _만 쓸 수 있습니다', 'Use letters, numbers, - and _ only')}</p>}
    {page === 'refs' && !items.length && <p className="kh-hint">{t('이 노트에 다른 블록이 없습니다', 'This note has no other blocks')}</p>}
  </>
}

function BlockMenu({ page, setPage, ...rest }: Omit<BodyProps, 'page' | 'setPage' | 'close'> & { page: BlockPage | null; setPage(p: BlockPage | null): void }) {
  const box = useRef<HTMLSpanElement>(null)
  const close = () => setPage(null)
  return <span className="nb-more" ref={box}>
    <IconButton sm on={!!page} data-ui="블록 메뉴" data-tip={t('더 보기', 'More')} className="tip-end" aria-label={t('더 보기', 'More')} aria-haspopup="menu" aria-expanded={!!page} onClick={() => setPage(page ? null : 'main')}>{Icon.more}</IconButton>
    {page && <Popover anchor={box} follow onClose={close} className="more-menu-pop pop-menu nb-menu" role="menu" data-ui="블록 메뉴 항목"><BlockMenuBody {...rest} page={page} setPage={setPage} close={close} /></Popover>}
  </span>
}

/**
 * 읽기 화면의 블록마다 띠 끝에 ⋯ 메뉴를 둔다 (명세 123). 본문은 글로 만든 HTML이라, 그린 뒤 띠를 찾아 단추를 끼운다.
 * 고치면 본문을 다시 그려 띠가 새것이 되므로, 어느 메뉴가 열렸는지는 여기서 기억한다: 태그를 잇달아 붙여도 메뉴가 닫히지 않는다.
 */
export function BlockMenus({ root, html, text, edit, canLabel }: { root: RefObject<HTMLElement | null>; html: string; text: string; edit: EditBlocks; canLabel: boolean }) {
  const blocks = useMemo(() => parseNoteBlocks(text), [text])
  const [heads, setHeads] = useState<{ n: number; el: Element }[]>([])
  const [open, setOpen] = useState<{ n: number; page: BlockPage } | null>(null)
  useLayoutEffect(() => {
    const found = [...root.current?.querySelectorAll<HTMLElement>('.nb[data-n]') ?? []].map((s) => ({ n: Number(s.dataset.n), kind: s.dataset.kind, el: s.querySelector('.nb-head')! }))
    // 그린 것과 읽은 것의 차례가 어긋나면 엉뚱한 블록을 고칠 수 있다: 그때는 메뉴를 두지 않는다
    setHeads(found.length === blocks.length && found.every((f) => blocks[f.n]?.kind === f.kind) ? found : [])
  }, [root, html, blocks])
  return heads.filter(({ n }) => blocks[n]).map(({ n, el }) => createPortal(
    <BlockMenu blocks={blocks} n={n} edit={edit} canLabel={canLabel} page={open?.n === n ? open.page : null} setPage={(page) => setOpen(page && { n, page })} />, el, String(n)))
}
