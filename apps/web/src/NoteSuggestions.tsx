import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LINES, showChange, type Shown } from './diffWeave'
import { pieceRenderer } from './noteRender'
import type { RenderOptions } from './ObsidianMarkdown'
import { useDocItems } from './reviewData'
import { BodyEdit } from './BodyEdit'
import { useOpenEdits, writeHunkDraft } from './hunkEdit'
import { foldedOf, hunkAt, inOrder, type ReviewItem } from './reviewItems'
import { drawer, placeOf, type Draw } from './reviewPlace'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { beginBodyEdit, openSuggestionReview, publishReviewOrder, retractReviewOrder, sameReviewTarget, takeSpot, useReviewDrawOwner, useSuggestionReview, type ReviewTarget } from './suggestionView'
import { t } from './i18n'
import { TagButton } from './parts/Tag'

/**
 * 내 문단에 대한 에이전트 고침은 제안으로 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ②).
 * 내가 마지막에 쓴 문단(git 기록)은 에이전트가 바로 바꾸지 못하고 제안으로 남는다. 노트 파일은 그대로이고, 「승인」을 눌러야 파일에 쓴다(12/1: 이름을 받기 → 승인으로).
 * 읽는 본문에는 바뀐 글이 제자리에 보인다 (12/27 사용자 결정, 피드백 「본문에서 이전 것과 바뀐 것」): 오른쪽 「수정 검토」 칸이 열려 있는 동안 뺀 글은 분홍 취소선, 넣은 글은 초록,
 * 그 문단 끝에 「제안 n」 태그. 누르면 칸의 그 제안으로 가고, 칸에서 고르면 본문이 그 자리로 온다. 두 번 누르거나 칸의 「수정」을 누르면 그 문단이 편집기로 바뀐다(BodyEdit.tsx). 칸을 닫으면 본문은 지금 파일의 글뿐이다.
 * (12/1 「카드 통일」부터 12/27까지는 제안의 문단만 칠했고, 이미 들어간 고침은 본문에 표시가 없었다.)
 * 왼쪽 「수정 검토」 화면에는 여러 노트의 제안이 모인다 (ReviewNote.tsx). 개념노트도 같다 (12/1 「개념노트 초안 검토」): 제안의 범위(scope)는 프로젝트 id 또는 library
 */

interface BodyProps {
  /** 본문을 그린 요소 */
  body: React.RefObject<HTMLElement | null>
  /** 본문의 글과 그리는 값: 끼워 보일 글도 본문과 같은 번호 · 이름 칩으로 그린다 */
  text: string; options: RenderOptions; asset?(name: string): string; title?: string
}

/** 읽는 연구노트 본문의 제안 표시 */
export function NoteSuggestions({ rid, file, ...p }: { rid: string; file: string } & BodyProps) {
  const doc = useMemo(() => ({ scope: rid, file }), [rid, file])
  return <BodyMarks doc={doc} {...p} />
}

/** 개념노트 본문의 제안 표시 (읽을 때만 부른다: 고치는 중에는 편집기가 본문을 가진다) */
export function ConceptSuggestions({ id, ...p }: { id: string } & BodyProps) {
  const doc = useMemo(() => ({ scope: LIBRARY_SCOPE, concept: id }), [id])
  return <BodyMarks doc={doc} {...p} />
}

function BodyMarks({ doc, body, text, options, asset, title }: { doc: ReviewTarget } & BodyProps) {
  const review = useSuggestionReview()
  // 칸을 나눠 두 문서가 보일 때는 고른 칸의 것만 수정 검토 칸과 잇는다
  const active = review.shown && sameReviewTarget(review.target, doc)
  const draw = useMemo(() => (active ? drawer(pieceRenderer(text, options, asset, title)) : null), [active, text, options, asset, title])
  useReviewDrawOwner(draw)
  const { items } = useDocItems(active)
  return active && draw && items.length ? <PlacedItems items={items} draw={draw} body={body} editor={(x, label) => <BodyEdit x={x} label={label} text={text} options={options} asset={asset} title={title} />} /> : null
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

function PlacedItems({ items, draw, body, editor }: { items: ReviewItem[]; draw: Draw; body: React.RefObject<HTMLElement | null>; editor(x: ReviewItem, label: string): React.ReactNode }) {
  // 제안마다 자리 하나: 「제안 n」 태그, 고치는 동안에는 그 문단의 편집기. 목록을 새로 받아도 같은 요소를 써서 커서와 되돌리기가 남는다. 본문이 다시 그려지면 표시가 빠지므로 다시 끼운다
  const [hosts] = useState(() => new Map<string, HTMLElement>())
  /** 「수정」이 열린 제안. 값 = 고치는 사이 그 문단이 바뀌었다(지금 글을 편집기 위에 다시 보인다) */
  const edits = useOpenEdits(useMemo(() => items.map((x) => ({ id: x.id, at: hunkAt(x) })), [items])), editKey = [...edits].map(([id, moved]) => `${id}${moved ? '!' : ''}`).join(' ')
  const editsNow = useRef(edits)
  editsNow.current = edits
  /** 자리를 옮기며 뺀 편집기의 커서: 다시 끼운 뒤 돌려준다 */
  const typing = useRef<HTMLElement | null>(null)
  /** 본문에서 자리를 찾은 제안들, 본문의 차례로 (「제안 n」의 n) */
  const [order, setOrder] = useState<string[]>([])
  /** 끼운 횟수: 고른 제안의 표시를 다시 단다 */
  const [placed, setPlaced] = useState(0)
  const { focus, spot } = useSuggestionReview()
  const orderNow = useRef(order)
  orderNow.current = order
  /** 접힌 제안 (개념노트, 칸과 같은 셈): 본문에는 태그만 있다 */
  const folded = foldedOf(inOrder(items, order), focus), foldKey = [...folded].sort().join(' ')
  const foldedNow = useRef(folded)
  foldedNow.current = folded
  // 본문 요소의 ref는 이 컴포넌트의 레이아웃 효과보다 늦게 붙으므로(부모) 그린 뒤의 효과에서 끼운다
  useEffect(() => {
    const el = body.current
    if (!el) return
    let done: Shown[] = [], missing = false, hidden: Element[] = []
    for (const id of [...hosts.keys()]) if (!items.some((x) => x.id === id)) { hosts.get(id)!.remove(); hosts.delete(id) }
    for (const x of items) if (!hosts.has(x.id)) hosts.set(x.id, document.createElement('span'))
    const clear = () => {
      const at = document.activeElement
      if (at instanceof HTMLElement && at.closest('.ns-edit') && el.contains(at)) typing.current = at
      hidden.forEach((b) => b.classList.remove('ns-off')); hidden = []
      hosts.forEach((h) => h.remove())
      for (const d of done.reverse()) { d.els.forEach((m) => { m.classList.remove('on'); delete m.dataset.nsId }); d.undo() }
      done = []
    }
    const place = () => {
      const root = el.querySelector('.ob-md') ?? el
      clear()
      const taken = new Set<Element>(), at: string[] = []
      missing = false
      for (const x of items) {
        const spotAt = placeOf(root, x, draw, taken)
        if (!spotAt) { missing = true; continue }
        const host = hosts.get(x.id)!, moved = editsNow.current.get(x.id)
        if (x.edit) spotAt.own.forEach((b) => taken.add(b))
        if (moved !== undefined) {
          // 고치는 문단: 바뀐 글 대신 편집기가 그 자리에 있다
          if (!moved) for (const b of spotAt.own) { b.classList.add('ns-off'); hidden.push(b) }
          host.className = 'ns-host is-edit'
          const after = spotAt.own[spotAt.own.length - 1] ?? spotAt.at?.after
          if (after) after.after(host); else if (spotAt.at?.before) spotAt.at.before.before(host); else continue
          at.push(x.id)
          continue
        }
        if (foldedNow.current.has(x.id)) {
          // 접힌 제안: 바뀐 글 없이 태그만. 새 글이면 붙을 자리의 앞에 온 것들 뒤에 (showChange와 같은 차례)
          const before = x.s?.add?.side === 'before', own = spotAt.own[before ? 0 : spotAt.own.length - 1]
          if (!own) continue
          let last: Element = own
          if (x.s?.add && !before) while (last.nextElementSibling?.matches('.rv-foreign, .ns-host')) last = last.nextElementSibling
          const inside = x.s?.add ? last.tagName === 'LI' : LINES.has(last.tagName)
          host.className = inside ? 'ns-host' : 'ns-host is-line'
          if (before) own.before(host); else if (inside) last.append(host); else last.after(host)
          at.push(x.id)
          continue
        }
        const shown = showChange(spotAt.own, spotAt.other, spotAt.side, spotAt.at)
        shown.els.forEach((m) => { m.dataset.nsId = x.id })
        done.push(shown)
        const last = shown.last ?? spotAt.own[spotAt.own.length - 1]
        if (!last) continue
        const line = LINES.has(last.tagName)
        host.className = line ? 'ns-host' : 'ns-host is-line'
        if (line) last.append(host); else last.after(host)
        at.push(x.id)
      }
      const next = at.sort((a, b) => (hosts.get(a)!.compareDocumentPosition(hosts.get(b)!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      setOrder((prev) => (sameList(prev, next) ? prev : next))
      setPlaced((n) => n + 1)
      if (typing.current?.isConnected) typing.current.focus({ preventScroll: true })
      typing.current = null
    }
    place()
    const foreign = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest('.ns-host')
    const watch = new MutationObserver((list) => {
      const lost = orderNow.current.some((id) => !el.contains(hosts.get(id) ?? null))
      if (!lost && !(missing && list.some((m) => !foreign(m.target)))) return
      place()
      watch.takeRecords() // 방금 끼운 것은 다시 보지 않는다
    })
    watch.observe(el, { childList: true, subtree: true })
    // 바뀐 글을 누르면 칸의 그 제안으로. 링크 · 인용 · 기록 하이라이트를 눌렀거나 글을 끌어 고르는 중이면 그 일을 둔다
    const markAt = (e: MouseEvent) => {
      const hit = e.target instanceof Element ? e.target : null, mark = hit?.closest<HTMLElement>('[data-ns-id]')
      return hit && mark && el.contains(mark) && !hit.closest('a, button, .ob-link, .ob-cite, .ob-output, .ob-file, [data-record-id]') ? mark.dataset.nsId! : null
    }
    const press = (e: MouseEvent) => {
      const id = markAt(e)
      if (id && window.getSelection()?.isCollapsed !== false) openSuggestionReview(id)
    }
    // 두 번 누르면 그 자리에서 고친다 (12/27). 다시 제안 중인 것은 고치지 않는다
    const twice = (e: MouseEvent) => {
      const id = markAt(e), x = items.find((v) => v.id === id)
      if (!x || x.s?.revising) return
      window.getSelection()?.removeAllRanges()
      openSuggestionReview(x.id)
      beginBodyEdit(x.id, { x: e.clientX, y: e.clientY })
      const { rv, h } = hunkAt(x)
      writeHunkDraft(rv, h, 'edit', x.after)
    }
    el.addEventListener('click', press)
    el.addEventListener('dblclick', twice)
    return () => { watch.disconnect(); el.removeEventListener('click', press); el.removeEventListener('dblclick', twice); clear() }
  }, [hosts, items, draw, body, editKey, foldKey])
  // 수정 검토 칸이 같은 차례로 보이게 알린다. 본문이 내려가면(다른 문서 · 고치기) 차례를 거둔다(칸은 온 차례로 보인다)
  useEffect(() => { publishReviewOrder(order) }, [order])
  useEffect(() => () => retractReviewOrder(orderNow.current), [])
  // 칸에서 보고 있는 제안은 본문의 표시 아래에 줄
  useEffect(() => { body.current?.querySelectorAll<HTMLElement>('[data-ns-id]').forEach((m) => m.classList.toggle('on', m.dataset.nsId === focus)) }, [focus, placed, body])
  // 칸에서 제안을 골랐다: 그 자리를 가운데로. 다 끼운 뒤에 간다
  useEffect(() => {
    if (!spot || !order.includes(spot.id) || !hosts.get(spot.id)?.isConnected) return
    const got = takeSpot(order), el = got && (body.current?.querySelector<HTMLElement>(`[data-ns-id="${CSS.escape(got.id)}"]`) ?? hosts.get(got.id))
    if (!el) return
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
    el.scrollIntoView({ block: 'center' })
    if (el.matches('.is-edit')) return // 고치는 문단은 커서와 왼쪽 줄이 알린다
    el.classList.add('ae-flash')
    setTimeout(() => el.classList.remove('ae-flash'), 1600)
  }, [spot, placed, order, hosts, body])
  const all = inOrder(items, order)
  return <>{order.flatMap((id) => {
    const x = items.find((v) => v.id === id), host = hosts.get(id)
    if (!x || !host) return []
    const label = t(`제안 ${all.indexOf(x) + 1}`, `Suggestion ${all.indexOf(x) + 1}`)
    if (edits.has(id)) return [createPortal(editor(x, label), host, id)]
    // 태그의 글은 CSS(data-label)로 그린다: 본문의 글(기록 하이라이트가 자리를 찾는 글)에 섞이지 않게
    return [createPortal(<TagButton type="button" className={`ns-tag ${focus === id ? 'on' : 'line'}`} data-ui="제안 표시" data-ui-item={x.section ?? x.title} data-label={label} aria-label={t(`${label}: 수정 검토에서 보기`, `${label}: open in edit review`)}
      title={x.reason} onClick={(e) => { e.stopPropagation(); openSuggestionReview(id) }} />, host, id)]
  })}</>
}
