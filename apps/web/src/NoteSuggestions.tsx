import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EditSuggestion } from './api'
import { useConceptRender } from './conceptRender'
import { useAgentEdits } from './projectQueries'
import { LIBRARY_SCOPE, SuggestionCard } from './SuggestionReview'
import { useRightMode } from './noteScreen'
import { openSuggestionReview, publishReviewOrder, retractReviewOrder, sameReviewTarget, takeSpot, useSuggestionReview, type ReviewTarget } from './suggestionView'
import { placeKey, shownHas } from './suggestionText'
import { t } from './i18n'
import { TagButton } from './parts/Tag'

/**
 * 내 문단에 대한 에이전트 고침은 제안으로 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ②).
 * 내가 마지막에 쓴 문단(git 기록)은 에이전트가 바로 바꾸지 못하고 제안으로 남는다. 노트 파일은 그대로이고, 「승인」을 눌러야 파일에 쓴다(12/1: 이름을 받기 → 승인으로).
 * 읽는 본문에는 고칠 곳의 하이라이트와 「제안 n」 태그만 둔다 (12/1 사용자 결정 「카드 통일」 › 제안은 칠하기만. 그 전에는 문단 밑에 카드가 끼어 본문이 길어졌다).
 * 칠한 곳이나 태그를 누르면 오른쪽 레일의 「수정 검토」 칸(ReviewPane.tsx)이 열리고 그 제안의 판단 카드(SuggestionReview.tsx)로 간다.
 * 수정 검토 화면에도 같은 카드가 모인다. 개념노트도 같다 (12/1 「개념노트 초안 검토」): 제안의 범위(scope)는 프로젝트 id 또는 library
 */

/** 옛 배치(notes/)와 주제 폴더 경로가 섞여도 노트 폴더 이름으로 맞춘다 */
const folder = (f: string) => f.split('/').slice(-2).join('/')

export function useNoteSuggestions(rid: string, file: string | undefined): EditSuggestion[] {
  const all = useAgentEdits(rid).data?.suggestions

  return useMemo(() => (all ?? []).filter((s) => file && s.target.kind === 'note' && (s.target.file === file || folder(s.target.file) === folder(file))), [all, file])
}

/** 개념노트 하나의 제안 (라이브러리 범위의 같은 화면 캐시) */
export function useConceptSuggestions(id: string): EditSuggestion[] {
  const all = useAgentEdits(LIBRARY_SCOPE).data?.suggestions
  return useMemo(() => (all ?? []).filter((s) => s.target.kind === 'concept' && s.target.id === id), [all, id])
}

/** 수정 검토 화면의 절: 그 프로젝트의 제안 모두. rid가 없으면 지식의 수정 검토(개념노트의 제안) */
export function SuggestionsSection({ list, rid }: { list: EditSuggestion[]; rid?: string }) {
  const options = useConceptRender(rid)
  if (!list.length) return null
  return (
    <section className="ae-sec" data-ui="내 문단 제안">
      <h2 className="ae-h">{t('제안', 'Suggestions')} <span className="rail-count">{list.length}</span></h2>
      <p className="muted ae-hint">{t('내가 쓴 문단이거나 확인한 노트 · 잠긴 노트라 에이전트가 파일을 바꾸지 않았습니다. 승인을 눌러야 노트에 씁니다.', 'You wrote these paragraphs, or the note is reviewed or locked, so the agent did not change the file. Approve writes it into the note.')}</p>
      {list.map((s) => <SuggestionCard key={s.id} s={s} rid={rid ?? LIBRARY_SCOPE} options={options} where wide />)}
    </section>
  )
}

/** 읽는 본문에서 제안마다 고칠 문단을 칠하고 그 뒤에 「제안 n」 태그를 둔다(문단을 못 찾으면 본문 맨 위에 태그만). body = 본문을 그린 요소 */
export function NoteSuggestions({ rid, file, body }: { rid: string; file: string; body: React.RefObject<HTMLElement | null> }) {
  const doc = useMemo(() => ({ scope: rid, file }), [rid, file])
  return <PlacedSuggestions list={useNoteSuggestions(rid, file)} doc={doc} body={body} />
}

/** 개념노트 본문의 제안 표시 (읽을 때만 부른다: 고치는 중에는 편집기가 본문을 가진다). body = 본문을 그린 요소 */
export function ConceptSuggestions({ id, body }: { id: string; body: React.RefObject<HTMLElement | null> }) {
  const doc = useMemo(() => ({ scope: LIBRARY_SCOPE, concept: id }), [id])
  return <PlacedSuggestions list={useConceptSuggestions(id)} doc={doc} body={body} />
}

/** 글 줄로 된 문단: 안의 글을 줄 따라 칠한다. 그 밖의 덩어리(목록 · 인용 · 코드 · 표 · 수식)는 덩어리째 칠하고 태그를 그 아래 줄에 둔다 */
const TEXT_BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

function PlacedSuggestions({ list, doc, body }: { list: EditSuggestion[]; doc: ReviewTarget; body: React.RefObject<HTMLElement | null> }) {
  // 제안마다 태그 자리 하나(그대로 둔다). 본문은 수식 · 그림을 그리며 다시 쓰여 끼운 자리가 빠질 수 있어, 빠지면 다시 끼운다
  const hosts = useMemo(() => new Map(list.map((s) => { const h = document.createElement('span'); h.className = 'ns-host'; return [s.id, h] as const })), [list])
  /** 본문에 놓인 차례 (「제안 n」의 n). 문단을 못 찾은 제안이 맨 앞 */
  const [order, setOrder] = useState<string[]>(() => list.map((s) => s.id))
  /** 다시 끼운 횟수: 고른 제안의 표시를 다시 단다 */
  const [placed, setPlaced] = useState(0)
  const review = useSuggestionReview()
  /** 이 본문이 지금 연 문서인가 (칸을 나눠 두 문서가 보일 때는 고른 칸의 것만 수정 검토 칸과 잇는다) */
  const current = sameReviewTarget(review.target, doc)
  const reviewShown = useRightMode() === 'review'
  const orderNow = useRef(order)
  orderNow.current = order
  // 본문 요소의 ref는 이 컴포넌트의 레이아웃 효과보다 늦게 붙으므로(부모) 그린 뒤의 효과에서 끼운다
  useEffect(() => {
    const el = body.current
    if (!el || !hosts.size) return
    const place = () => {
      const root = el.querySelector('.ob-md') ?? el
      const blocks = [...root.children].filter((c) => !c.classList.contains('ns-host'))
      const at = new Map<string, number>()
      let moved = false
      for (const s of list) {
        const host = hosts.get(s.id)!
        if (host.isConnected && root.contains(host)) {
          let block = host.classList.contains('is-line') ? host.previousElementSibling : host.parentElement
          while (block?.classList.contains('ns-host')) block = block.previousElementSibling
          at.set(s.id, block ? blocks.indexOf(block) : -1)
          continue
        }
        moved = true
        // 같은 문단의 제안이 여럿이면(다른 대화의 새 문단, 12/27) 칠은 하나를 함께 쓰고 태그를 앞 제안의 태그 뒤에 나란히 둔다
        const twins = list.filter((o) => o.id !== s.id && o.before === s.before && o.section === s.section && (at.get(o.id) ?? -1) >= 0)
        const twin = twins[twins.length - 1]
        if (twin) {
          const beside = hosts.get(twin.id)!
          host.classList.toggle('is-line', beside.classList.contains('is-line'))
          beside.after(host)
          at.set(s.id, at.get(twin.id)!)
          const mark = el.querySelector<HTMLElement>(`[data-ns-id="${CSS.escape(twins[0]!.id)}"]`)
          if (mark) mark.dataset.nsAlso = [mark.dataset.nsAlso, s.id].filter(Boolean).join(' ')
          continue
        }
        const key = placeKey(s.before)
        const block = key ? blocks.find((c) => !(c instanceof HTMLElement && c.querySelector(':scope > [data-ns-id]')) && !(c instanceof HTMLElement && c.dataset.nsId) && shownHas(c.textContent ?? '', key)) : undefined
        at.set(s.id, block ? blocks.indexOf(block) : -1)
        if (block instanceof HTMLElement && TEXT_BLOCK.has(block.tagName)) {
          const hl = document.createElement('span')
          hl.className = 'ns-hl'
          hl.dataset.nsId = s.id
          hl.append(...block.childNodes)
          host.classList.remove('is-line')
          block.append(hl, host)
        } else if (block instanceof HTMLElement) {
          block.classList.add('ns-hl-block')
          block.dataset.nsId = s.id
          host.classList.add('is-line')
          block.after(host)
        } else {
          host.classList.add('is-line')
          root.prepend(host)
        }
      }
      const next = list.map((s, i) => [s.id, at.get(s.id) ?? -1, i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0])
      setOrder((prev) => (sameList(prev, next) ? prev : next))
      if (moved) setPlaced((n) => n + 1)
    }
    place()
    const watch = new MutationObserver(place)
    watch.observe(el, { childList: true, subtree: true })
    // 칠한 곳을 누르면 수정 검토 보기로. 링크 · 인용 · 기록 하이라이트를 눌렀거나 글을 끌어 고르는 중이면 그 일을 둔다
    const press = (e: MouseEvent) => {
      const hit = e.target instanceof Element ? e.target : null
      const mark = hit?.closest<HTMLElement>('[data-ns-id]')
      if (!hit || !mark || !el.contains(mark) || hit.closest('a, button, .ob-link, .ob-cite, .ob-output, .ob-file, [data-record-id]')) return
      if (window.getSelection()?.isCollapsed === false) return
      openSuggestionReview(mark.dataset.nsId!)
    }
    el.addEventListener('click', press)
    return () => {
      watch.disconnect()
      el.removeEventListener('click', press)
      hosts.forEach((h) => h.remove())
      el.querySelectorAll<HTMLElement>('.ns-hl').forEach((hl) => hl.replaceWith(...hl.childNodes))
      el.querySelectorAll<HTMLElement>('.ns-hl-block').forEach((b) => { b.classList.remove('ns-hl-block', 'on'); delete b.dataset.nsId; delete b.dataset.nsAlso })
    }
  }, [hosts, list, body])
  // 수정 검토 칸이 같은 차례로 카드를 보이게 알린다. 본문이 내려가면(다른 문서 · 고치기) 차례를 거둔다(칸은 온 차례로 보인다)
  useEffect(() => { if (current && order.length) publishReviewOrder(order) }, [current, order])
  useEffect(() => () => retractReviewOrder(orderNow.current), [])
  // 수정 검토 칸에서 보고 있는 제안은 본문의 칠을 진하게
  const focus = current && reviewShown ? review.focus : null
  useEffect(() => {
    const el = body.current
    if (!el) return
    el.querySelectorAll<HTMLElement>('[data-ns-id]').forEach((m) => m.classList.toggle('on', !!focus && (m.dataset.nsId === focus || !!m.dataset.nsAlso?.split(' ').includes(focus))))
  }, [focus, placed, body])
  // 카드에서 「노트에서 이 자리로」를 눌렀다: 그 문단을(못 찾은 제안은 맨 위의 태그를) 가운데로. 문단을 다 끼운 뒤에 간다
  useEffect(() => {
    if (!review.spot || !list.length || !hosts.get(list[0]!.id)?.isConnected) return
    const id = takeSpot(list.map((s) => s.id))
    const at = id ? body.current?.querySelector<HTMLElement>(`[data-ns-id="${CSS.escape(id)}"]`) ?? hosts.get(id) : undefined
    if (!at) return
    at.classList.add('ae-flash')
    at.scrollIntoView({ block: 'center' })
    setTimeout(() => at.classList.remove('ae-flash'), 1600)
  }, [review.spot, placed, hosts, list, body])
  return <>{list.map((s) => {
    const n = order.indexOf(s.id) + 1
    const label = t(`제안 ${n}`, `Suggestion ${n}`)
    // 태그의 글은 CSS(data-label)로 그린다: 본문의 글(기록 하이라이트가 자리를 찾는 글)에 섞이지 않게
    return createPortal(<TagButton type="button" className={`ns-tag ${focus === s.id ? 'on' : 'line'}`} data-ui="제안 표시" data-ui-item={s.section ?? s.title} data-label={label} aria-label={t(`${label}: 수정 검토에서 보기`, `${label}: open in edit review`)}
      title={s.reason} onClick={(e) => { e.stopPropagation(); openSuggestionReview(s.id) }} />, hosts.get(s.id)!, s.id)
  })}</>
}
