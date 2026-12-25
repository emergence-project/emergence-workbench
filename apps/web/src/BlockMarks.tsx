import { blockEmbeds, parseNoteBlocks } from '@rw/core'
import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** 띠에 표시를 둘 블록: 이 노트의 블록은 이름표로, 끼워 넣은 블록은 적힌 참조로 가리킨다 */
export type MarkedBlock = { label: string } | { ref: string }

/**
 * 읽기 화면의 블록 띠에 확장이 내는 표시 하나를 둔다 (명세 123의 검증 상태). 본문은 글로 만든 HTML이라 그린 뒤 띠를 찾아 끼운다.
 * 이름표가 없는 블록은 맡긴 적이 없으므로 표시가 없다. ⋯ 메뉴와 따로 두어, 고칠 수 없는 노트에서도 보인다
 */
export function BlockMarks({ root, html, text, mark }: { root: RefObject<HTMLElement | null>; html: string; text: string; mark(at: MarkedBlock): ReactNode }) {
  const [heads, setHeads] = useState<{ key: string; at: MarkedBlock; el: Element }[]>([])
  useLayoutEffect(() => {
    const blocks = parseNoteBlocks(text), embeds = blockEmbeds(text)
    const own = [...root.current?.querySelectorAll<HTMLElement>('.nb[data-n]') ?? []]
    // 그린 것과 읽은 것의 차례가 어긋나면 엉뚱한 블록의 상태를 보일 수 있다: 그때는 두지 않는다 (BlockMenus와 같다)
    const same = own.length === blocks.length && own.every((s) => blocks[Number(s.dataset.n)]?.kind === s.dataset.kind)
    setHeads([
      ...(same ? own : []).flatMap((s) => { const label = blocks[Number(s.dataset.n)]?.label, el = s.querySelector('.nb-head'); return label && el ? [{ key: `n${s.dataset.n}`, at: { label }, el }] : [] }),
      ...[...root.current?.querySelectorAll<HTMLElement>('.nb[data-embed]') ?? []].flatMap((s) => { const ref = s.dataset.ref ?? '', el = s.querySelector('.nb-head'); return el && embeds[Number(s.dataset.embed)]?.ref === ref ? [{ key: `e${s.dataset.embed}`, at: { ref }, el }] : [] }),
    ])
  }, [root, html, text])
  return heads.map(({ key, at, el }) => createPortal(<span className="nb-mark">{mark(at)}</span>, el, key))
}
