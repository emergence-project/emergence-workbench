import { BLOCK_KINDS, blockEmbeds, blockKindName, blockRefTo, editNoteBlock, findBlock, isTagName, removeBlockEmbed, toggleBlockRef, type BlockMark, type BlockPatch, type NoteBlock, parseNoteBlocks } from '@rw/core'
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { docsApi } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton } from './parts/Button'
import { row, type MoreItem } from './parts/MoreMenu'
import { Popover } from './parts/Popover'
import { PaintDots } from './RecordMenus'
import type { FoundBlock } from './noteBlocks'

/** 노트의 글을 고치는 함수를 넘겨 저장한다. 그 사이 블록이 바뀌었으면 함수가 null을 준다 */
export type EditBlocks = (change: (src: string) => string | null) => void
export type BlockPage = 'main' | 'kind' | 'tags' | 'refs'

/** 참조로 고를 다른 노트의 블록 (명세 123). label은 그 노트에 이름표를 붙이고 돌려준다 */
export interface OtherBlocks { doc: string; blocks: (NoteBlock & Pick<FoundBlock, 'rid' | 'doc' | 'note' | 'n' | 'locked'>)[]; label(b: OtherBlocks['blocks'][number]): Promise<string> }

/** 그 블록이 있는 곳(프로젝트 · 라이브러리)의 노트에 이름표를 붙인다 */
export const labelOther: OtherBlocks['label'] = (b) => docsApi(b.rid).labelBlock(b)

/** 메뉴를 연 뒤 그 블록이 바깥에서 바뀌었을 때 */
export const BLOCK_CHANGED = () => t('그 사이 블록이 바뀌어 고치지 않았습니다. 다시 해 주세요.', 'Not changed: the block changed meanwhile. Try again.')

/** 적은 글을 태그 이름으로: 빈칸은 - 로. 쓸 수 없는 글자가 있으면 null */
export function tagFrom(text: string): string | null {
  const name = text.trim().replace(/^#/, '').trim().replace(/\s+/g, '-')
  return isTagName(name) ? name : null
}

const patch = (blocks: NoteBlock[], n: number, edit: EditBlocks, p: BlockPatch) => edit((src) => editNoteBlock(src, n, blocks[n]!, p))

/** 이 블록의 태그(켜짐), 이 노트와 다른 노트의 블록이 쓰는 태그(꺼짐) */
export function tagItems(blocks: NoteBlock[], n: number, edit: EditBlocks, others?: OtherBlocks): MoreItem[] {
  const { tags } = blocks[n]!
  return [...new Set([...tags, ...[...blocks, ...others?.blocks ?? []].flatMap((b) => b.tags)])].map((x) => ({
    label: x, checked: tags.includes(x),
    onClick: () => patch(blocks, n, edit, { tags: tags.includes(x) ? tags.filter((y) => y !== x) : [...tags, x] }),
  }))
}

const blockName = (b: NoteBlock) => b.title || b.body.split('\n')[0]!.slice(0, 40) || blockKindName(b.kind)

/** 이 노트의 다른 블록, 다른 노트의 블록, 그리고 지금은 찾을 수 없는 참조 */
export function refItems(blocks: NoteBlock[], n: number, edit: EditBlocks, canLabel: boolean, others?: OtherBlocks): MoreItem[] {
  const { refs } = blocks[n]!
  const here = new Set(blocks.flatMap((b) => (b.label ? [`#^${b.label}`] : [])))
  const far = others?.blocks.filter((b) => b.doc !== others.doc) ?? []
  const foundAt = new Map(refs.map((r) => [r, others && !here.has(r) ? findBlock(far, r, others.doc) : null]))
  const cannot = t('이 블록은 아직 참조할 수 없습니다', 'This block cannot be referenced yet')
  return [
    ...blocks.flatMap((b, m): MoreItem[] => (m === n ? [] : [{
      id: String(m), label: blockName(b), note: blockKindName(b.kind), checked: !!b.label && refs.includes(`#^${b.label}`),
      ...(!canLabel && !b.label && { disabled: true, tip: cannot }),
      onClick: () => edit((src) => toggleBlockRef(src, n, blocks[n]!, m)),
    }])),
    // 이미 고른 것을 앞에 둔다
    ...far.map((b) => ({ b, used: refs.filter((r) => foundAt.get(r) === b) })).sort((x, y) => Number(!!y.used.length) - Number(!!x.used.length)).map(({ b, used }): MoreItem => ({
      id: `${b.rid}#${b.doc}#${b.from}#${b.n}`, label: blockName(b), note: b.note, checked: !!used.length,
      ...(!b.label && b.locked && { disabled: true, tip: cannot }),
      onClick: async () => {
        if (used.length) return patch(blocks, n, edit, { refs: refs.filter((r) => !used.includes(r)) })
        try {
          const label = b.label ?? await others!.label(b)
          patch(blocks, n, edit, { refs: [...refs, blockRefTo({ ...b, label }, others!.doc)] })
        } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) }
      },
    })),
    ...refs.filter((r) => !here.has(r) && !foundAt.get(r)).map((r): MoreItem => ({
      id: r, label: r.split('#')[0] || r, note: r.includes('#^') && !r.startsWith('#') ? t('다른 노트', 'Other note') : t('찾을 수 없음', 'Not found'), checked: true,
      onClick: () => patch(blocks, n, edit, { refs: refs.filter((x) => x !== r) }),
    })),
  ]
}

interface BodyProps { /** 확장이 낸 세부정보 열기 (명세 123 기계 검증) */ detail?(): void; /** 이 블록의 버전 기록 열기 */ history?(): void; others?: OtherBlocks; blocks: NoteBlock[]; n: number; page: BlockPage; setPage(p: BlockPage): void; close(): void; edit: EditBlocks; canLabel: boolean }

/** 태그 · 참조 목록에 한 번에 보이는 수. 더 있으면 찾아서 고른다 */
const LIST_SHOWN = 12

export function BlockMenuBody({ blocks, n, page, setPage, close, edit, canLabel, others, history, detail }: BodyProps) {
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
    {detail && row({ label: t('세부정보', 'Details'), divider: true, ui: '블록 세부정보', onClick: detail }, close, true)}
    {history && row({ label: t('버전 기록', 'Version history'), divider: !detail, ui: '블록 버전 기록', onClick: history }, close, true)}
  </>
  const names = { kind: t('종류', 'Kind'), tags: t('태그', 'Tags'), refs: t('참조', 'References') }
  const items = page === 'kind'
    ? BLOCK_KINDS.map((k): MoreItem => ({ label: blockKindName(k), checked: b.kind === k, radio: { group: names.kind }, onClick: () => { if (k !== b.kind) patch(blocks, n, edit, { kind: k }) } }))
    : page === 'tags' ? tagItems(blocks, n, edit, others) : refItems(blocks, n, edit, canLabel, others)
  const name = tagFrom(draft)
  const q = draft.trim().toLowerCase()
  const hits = !q ? items : page === 'tags' ? items.filter((x) => x.label.toLowerCase().includes((name ?? q).toLowerCase())) : items.filter((x) => `${x.label} ${x.note ?? ''}`.toLowerCase().includes(q))
  const shown = page === 'kind' ? hits : hits.slice(0, LIST_SHOWN)
  const finds = page === 'tags' ? t('태그 찾기나 새 태그', 'Find or add a tag') : page === 'refs' && items.length > LIST_SHOWN ? t('제목이나 노트 이름으로 찾기', 'Find by title or note name') : ''
  const add = () => { if (name && !b.tags.includes(name)) patch(blocks, n, edit, { tags: [...b.tags, name] }); if (name) setDraft('') }
  return <>
    <button type="button" className="nb-back" role="menuitem" onClick={() => setPage('main')}><span className="more-menu-lead" aria-hidden>{Icon.back}</span><span className="more-menu-label">{names[page]}</span></button>
    {/* 부품 예외: 고르기 상자와 같은 모양의 찾기 입력란 (분류 고르기와 같음) */}
    {finds && <input className="rs-select nb-tag-input" autoFocus value={draft} aria-label={finds} placeholder={finds} onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => { if (page === 'tags' && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } }} />}
    {shown.map((it) => row(it, close, true))}
    {page === 'tags' && name && !items.some((x) => x.label === name) && row({ label: t(`「${name}」 새로 만들기`, `Create “${name}”`), onClick: add }, () => {}, true)}
    {page === 'tags' && draft.trim() && !name && <p className="kh-hint">{t('글자, 숫자, -, _만 쓸 수 있습니다', 'Use letters, numbers, - and _ only')}</p>}
    {hits.length > shown.length && <p className="kh-hint">{t(`${hits.length - shown.length}개 더 있음. 찾아서 고르세요`, `${hits.length - shown.length} more. Search to find them`)}</p>}
    {page === 'refs' && !shown.length && <p className="kh-hint">{q ? t('맞는 블록이 없습니다', 'No matching blocks') : t('다른 블록이 없습니다', 'No other blocks')}</p>}
  </>
}

/** 끼워 넣은 블록의 메뉴: 고치는 일은 원래 블록에서만 한다. open이 없으면 원래 블록을 찾지 못한 것 */
export function EmbedMenuBody({ open, remove, close }: { open?(): void; remove(): void; close(): void }) {
  return <>
    {open && row({ label: t('원래 블록 열기', 'Open original block'), onClick: open }, close, true)}
    {row({ label: t('끼워 넣기 제거', 'Remove embed'), onClick: remove }, close, true)}
  </>
}

function EmbedMenu(props: { open?(): void; remove(): void }) {
  const box = useRef<HTMLSpanElement>(null)
  const [on, setOn] = useState(false)
  const close = () => setOn(false)
  return <span className="nb-more" ref={box}>
    <IconButton sm on={on} data-ui="끼워 넣은 블록 메뉴" data-tip={t('더 보기', 'More')} className="tip-end" aria-label={t('더 보기', 'More')} aria-haspopup="menu" aria-expanded={on} onClick={() => setOn(!on)}>{Icon.more}</IconButton>
    {on && <Popover anchor={box} follow onClose={close} className="more-menu-pop pop-menu nb-menu" role="menu"><EmbedMenuBody {...props} close={close} /></Popover>}
  </span>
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
export function BlockMenus({ root, html, text, edit, canLabel, others, openRef, onHistory, onDetail }: { root: RefObject<HTMLElement | null>; html: string; text: string; edit: EditBlocks; canLabel: boolean; others?: OtherBlocks; openRef?(ref: string): void; onDetail?(n: number, label?: string): void; onHistory?(b: BlockMark): void }) {
  const blocks = useMemo(() => parseNoteBlocks(text), [text])
  const [heads, setHeads] = useState<{ n: number; el: Element }[]>([])
  const [embeds, setEmbeds] = useState<{ n: number; ref: string; gone: boolean; el: Element }[]>([])
  const [open, setOpen] = useState<{ n: number; page: BlockPage } | null>(null)
  useLayoutEffect(() => {
    const found = [...root.current?.querySelectorAll<HTMLElement>('.nb[data-n]') ?? []].map((s) => ({ n: Number(s.dataset.n), kind: s.dataset.kind, el: s.querySelector('.nb-head')! }))
    // 그린 것과 읽은 것의 차례가 어긋나면 엉뚱한 블록을 고칠 수 있다: 그때는 메뉴를 두지 않는다
    setHeads(found.length === blocks.length && found.every((f) => blocks[f.n]?.kind === f.kind) ? found : [])
    const here = blockEmbeds(text)
    const inset = [...root.current?.querySelectorAll<HTMLElement>('.nb[data-embed]') ?? []].map((s) => ({ n: Number(s.dataset.embed), ref: s.dataset.ref ?? '', gone: s.classList.contains('nb-gone'), el: s.querySelector('.nb-head, .nb-body')! }))
    setEmbeds(inset.every((e) => here[e.n]?.ref === e.ref) ? inset : [])
  }, [root, html, blocks, text])
  return [...heads.filter(({ n }) => blocks[n]).map(({ n, el }) => createPortal(
    <BlockMenu blocks={blocks} n={n} edit={edit} canLabel={canLabel} others={others} detail={onDetail && (() => onDetail(n, blocks[n]!.label))} history={onHistory && (() => { const { kind, title, label } = blocks[n]!; onHistory({ n, kind, title, ...(label && { label }) }) })} page={open?.n === n ? open.page : null} setPage={(page) => setOpen(page && { n, page })} />, el, String(n))),
  ...embeds.map(({ n, ref, gone, el }) => createPortal(
    <EmbedMenu {...(!gone && openRef && { open: () => openRef(ref) })} remove={() => edit((src) => removeBlockEmbed(src, n, ref))} />, el, `embed-${n}`))]
}
