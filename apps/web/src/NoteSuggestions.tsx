import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EditSuggestion } from './api'
import { useConceptRender } from './conceptRender'
import { LINES, showChange, type Shown } from './diffWeave'
import { pieceRenderer } from './noteRender'
import type { RenderOptions } from './ObsidianMarkdown'
import { useDocItems } from './reviewData'
import { inOrder, type ReviewItem } from './reviewItems'
import { drawer, placeOf, type Draw } from './reviewPlace'
import { LIBRARY_SCOPE, SuggestionCard } from './SuggestionReview'
import { openSuggestionReview, publishReviewOrder, retractReviewOrder, sameReviewTarget, takeSpot, useReviewDrawOwner, useSuggestionReview, type ReviewTarget } from './suggestionView'
import { t } from './i18n'
import { TagButton } from './parts/Tag'

/**
 * 내 문단에 대한 에이전트 고침은 제안으로 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ②).
 * 내가 마지막에 쓴 문단(git 기록)은 에이전트가 바로 바꾸지 못하고 제안으로 남는다. 노트 파일은 그대로이고, 「승인」을 눌러야 파일에 쓴다(12/1: 이름을 받기 → 승인으로).
 * 읽는 본문에는 바뀐 글이 제자리에 보인다 (12/27 사용자 결정, 피드백 「본문에서 이전 것과 바뀐 것」): 오른쪽 「수정 검토」 칸이 열려 있는 동안 뺀 글은 분홍 취소선, 넣은 글은 초록,
 * 그 문단 끝에 「제안 n」 태그. 누르면 칸의 그 제안으로 가고, 칸에서 고르면 본문이 그 자리로 온다. 칸을 닫으면 본문은 지금 파일의 글뿐이다.
 * (12/1 「카드 통일」부터 12/27까지는 제안의 문단만 칠했고, 이미 들어간 고침은 본문에 표시가 없었다.)
 * 수정 검토 화면에는 같은 제안이 카드로 모인다. 개념노트도 같다 (12/1 「개념노트 초안 검토」): 제안의 범위(scope)는 프로젝트 id 또는 library
 */

/** 수정 검토 화면의 절: 그 프로젝트의 제안 모두. rid가 없으면 지식의 수정 검토(개념노트의 제안) */
export function SuggestionsSection({ list, rid }: { list: EditSuggestion[]; rid?: string }) {
  const options = useConceptRender(rid)
  if (!list.length) return null
  return (
    <section className="ae-sec" data-ui="내 문단 제안">
      <h2 className="ae-h">{t('아직 노트에 넣지 않은 제안', 'Suggestions not in the note yet')} <span className="rail-count">{list.length}</span></h2>
      <p className="muted ae-hint">{t('내가 쓴 문단이거나 확인한 노트 · 잠긴 노트라 에이전트가 파일을 바꾸지 않았습니다. 승인을 눌러야 노트에 씁니다.', 'You wrote these paragraphs, or the note is reviewed or locked, so the agent did not change the file. Approve writes it into the note.')}</p>
      {list.map((s) => <SuggestionCard key={s.id} s={s} rid={rid ?? LIBRARY_SCOPE} options={options} where wide />)}
    </section>
  )
}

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
  return active && draw && items.length ? <PlacedItems items={items} draw={draw} body={body} /> : null
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

function PlacedItems({ items, draw, body }: { items: ReviewItem[]; draw: Draw; body: React.RefObject<HTMLElement | null> }) {
  // 제안마다 태그 자리 하나(그대로 둔다). 본문이 다시 그려지면 표시가 빠지므로 다시 끼운다
  const hosts = useMemo(() => new Map(items.map((x) => { const h = document.createElement('span'); h.className = 'ns-host'; return [x.id, h] as const })), [items])
  /** 본문에서 자리를 찾은 제안들, 본문의 차례로 (「제안 n」의 n) */
  const [order, setOrder] = useState<string[]>([])
  /** 끼운 횟수: 고른 제안의 표시를 다시 단다 */
  const [placed, setPlaced] = useState(0)
  const { focus, spot } = useSuggestionReview()
  const orderNow = useRef(order)
  orderNow.current = order
  // 본문 요소의 ref는 이 컴포넌트의 레이아웃 효과보다 늦게 붙으므로(부모) 그린 뒤의 효과에서 끼운다
  useEffect(() => {
    const el = body.current
    if (!el) return
    let done: Shown[] = [], missing = false
    const clear = () => { hosts.forEach((h) => h.remove()); for (const d of done.reverse()) { d.els.forEach((m) => { m.classList.remove('on'); delete m.dataset.nsId }); d.undo() } done = [] }
    const place = () => {
      const root = el.querySelector('.ob-md') ?? el
      clear()
      const taken = new Set<Element>(), at: string[] = []
      missing = false
      for (const x of items) {
        const spotAt = placeOf(root, x, draw, taken)
        if (!spotAt) { missing = true; continue }
        const shown = showChange(spotAt.own, spotAt.other, spotAt.side, spotAt.at), host = hosts.get(x.id)!
        if (x.edit) spotAt.own.forEach((b) => taken.add(b))
        shown.els.forEach((m) => { m.dataset.nsId = x.id })
        done.push(shown)
        const last = shown.last ?? spotAt.own[spotAt.own.length - 1]
        if (!last) continue
        const line = LINES.has(last.tagName)
        host.classList.toggle('is-line', !line)
        if (line) last.append(host); else last.after(host)
        at.push(x.id)
      }
      const next = at.sort((a, b) => (hosts.get(a)!.compareDocumentPosition(hosts.get(b)!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      setOrder((prev) => (sameList(prev, next) ? prev : next))
      setPlaced((n) => n + 1)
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
    const press = (e: MouseEvent) => {
      const hit = e.target instanceof Element ? e.target : null, mark = hit?.closest<HTMLElement>('[data-ns-id]')
      if (!hit || !mark || !el.contains(mark) || hit.closest('a, button, .ob-link, .ob-cite, .ob-output, .ob-file, [data-record-id]')) return
      if (window.getSelection()?.isCollapsed === false) return
      openSuggestionReview(mark.dataset.nsId!)
    }
    el.addEventListener('click', press)
    return () => { watch.disconnect(); el.removeEventListener('click', press); clear() }
  }, [hosts, items, draw, body])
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
    el.classList.add('ae-flash')
    el.scrollIntoView({ block: 'center' })
    setTimeout(() => el.classList.remove('ae-flash'), 1600)
  }, [spot, placed, order, hosts, body])
  const all = inOrder(items, order)
  return <>{order.flatMap((id) => {
    const x = items.find((v) => v.id === id), host = hosts.get(id)
    if (!x || !host) return []
    const label = t(`제안 ${all.indexOf(x) + 1}`, `Suggestion ${all.indexOf(x) + 1}`)
    // 태그의 글은 CSS(data-label)로 그린다: 본문의 글(기록 하이라이트가 자리를 찾는 글)에 섞이지 않게
    return [createPortal(<TagButton type="button" className={`ns-tag ${focus === id ? 'on' : 'line'}`} data-ui="제안 표시" data-ui-item={x.section ?? x.title} data-label={label} aria-label={t(`${label}: 수정 검토에서 보기`, `${label}: open in edit review`)}
      title={x.reason} onClick={(e) => { e.stopPropagation(); openSuggestionReview(id) }} />, host, id)]
  })}</>
}
