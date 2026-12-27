import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { AgentLogo } from './agentLogos'
import { api, conceptsApi, notesApi } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { leadAgent } from './recordAgent'
import { agentRefs, refAt, refKindName, type RefAt, type RefItem } from './refText'
import { parseRoute } from './router'

type Field = HTMLTextAreaElement | HTMLInputElement
type Handle = { items: RefItem[]; hi: number; move(by: number): void }

/** 지금 화면의 프로젝트. 프로젝트 밖(지식 · 피드백 등)이면 없다: 개념노트와 문헌만 찾는다 */
export function hereRid(): string | undefined {
  const r = parseRoute(location.hash)
  return 'rid' in r && typeof r.rid === 'string' && r.rid !== LIBRARY_RID ? r.rid : undefined
}

/** 「Heawood 1890」: 첫 저자의 성과 해. 없으면 제목 */
export function paperName(e: { key: string; title?: string; author?: string; year?: string }): string {
  const first = e.author?.split(/\s+and\s+/)[0]?.trim() ?? ''
  const family = first.includes(',') ? first.split(',')[0]! : first.split(/\s+/).pop() ?? ''
  return [family.replace(/[{}]/g, ''), e.year].filter(Boolean).join(' ') || e.title || e.key
}

const PER_KIND = 3

/**
 * 이름으로 찾기: 종류마다 셋까지. 파일은 많아 두 글자부터.
 * 서버는 본문에서도 찾고, 새 답이 오기 전에는 앞 글자의 답을 이어 보인다. 그래서 지금 적은 낱말이 모두 이름에 있는 것만 남긴다(바로 Enter를 쳐도 다른 것이 골라지지 않게)
 */
function useRefSearch(query: string, rid: string | undefined): RefItem[] {
  const q = query.toLowerCase(), words = q.split(/\s+/).filter(Boolean)
  const has = (...s: (string | undefined)[]) => { const all = s.filter(Boolean).join(' ').toLowerCase(); return words.every((w) => all.includes(w)) }
  const notes = useQuery({ queryKey: qk.notes(rid ?? ''), queryFn: () => notesApi(rid ?? '').list(), enabled: !!rid }).data ?? []
  const concepts = useQuery({ queryKey: ['ref-search', 'concept', query], queryFn: () => conceptsApi.list({ q: query, limit: 50, showEmpty: true }), placeholderData: keepPreviousData, staleTime: 30_000, retry: false }).data?.items ?? []
  const papers = useQuery({ queryKey: ['ref-search', 'paper', rid, query], queryFn: () => conceptsApi.bib(query, rid), placeholderData: keepPreviousData, staleTime: 30_000, retry: false }).data ?? []
  const files = useQuery({ queryKey: qk.repoTree(rid ?? ''), queryFn: () => api.research(rid ?? '').repoTree(), enabled: !!rid && q.length >= 2 }).data?.files ?? []
  const noteFiles = new Set(notes.map((n) => n.file))
  return [
    ...notes.filter((n) => has(n.title, n.file)).slice(0, PER_KIND).map((n): RefItem => ({ kind: 'note', key: n.file, title: n.title })),
    ...concepts.filter((c) => has(c.title, c.link, ...c.aliases)).slice(0, PER_KIND).map((c): RefItem => ({ kind: 'concept', key: c.id, title: c.title, ...(c.link && { link: c.link }) })),
    ...papers.filter((p) => has(p.key, p.title?.replace(/[{}]/g, ''), p.author, p.year)).slice(0, PER_KIND).map((p): RefItem => ({ kind: 'paper', key: p.key, title: p.title?.replace(/[{}]/g, '') || p.key, meta: paperName(p) })),
    ...(q.length >= 2 ? files.filter((f) => has(f.path) && !noteFiles.has(f.path)).slice(0, PER_KIND).map((f): RefItem => ({ kind: 'file', key: f.path, title: f.path.split('/').pop() ?? f.path, meta: f.path })) : []),
  ]
}

/**
 * 입력란 바로 아래(자리가 없으면 위)의 목록. 화면 맨 위 층(popover)에 띄운다: 창 · 스크롤 칸 안의 입력란에서도 잘리지 않고, 밖을 누른 것으로 세지 않는다.
 * 맞는 것이 없으면 그리지 않는다
 */
function RefMenu({ field, query, agents, rid, handle, onPick }: { field: RefObject<Field | null>; query: string; agents: RefItem[]; rid?: string; handle: RefObject<Handle | null>; onPick(x: RefItem): void }) {
  const found = useRefSearch(query, rid), items = [...agents, ...found]
  const [hi, setHi] = useState(0)
  const at = Math.min(hi, Math.max(0, items.length - 1))
  useEffect(() => setHi(0), [query])
  useLayoutEffect(() => {
    handle.current = { items, hi: at, move: (by) => setHi((at + by + items.length) % items.length) }
    return () => { handle.current = null }
  })
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    if (!el.matches(':popover-open')) el.showPopover()
    const place = () => {
      const f = field.current?.getBoundingClientRect()
      if (!f) return
      const gap = 4, below = innerHeight - f.bottom - gap * 2, up = below < Math.min(el.scrollHeight, 240) && f.top > below
      Object.assign(el.style, { left: `${f.left}px`, width: `${f.width}px`, maxHeight: `${Math.min(280, up ? f.top - gap * 2 : below)}px`, top: up ? 'auto' : `${f.bottom + gap}px`, bottom: up ? `${innerHeight - f.top + gap}px` : 'auto' })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  })
  useEffect(() => { box.current?.querySelectorAll('[role="option"]')[at]?.scrollIntoView({ block: 'nearest' }) }, [at])
  if (!items.length) return null
  /** from = 이 묶음의 첫 줄이 전체에서 몇째인지: ↑ ↓는 묶음을 건너 이어진다 */
  const rows = (list: RefItem[], from: number) => list.map((x, n) => {
    const i = from + n, agent = x.kind === 'agent' ? leadAgent(x.title)?.agent : undefined
    return <button key={`${x.kind}:${x.key}`} type="button" role="option" tabIndex={-1} aria-selected={i === at} className={`ac-menu-item${i === at ? ' on' : ''}`} title={x.meta ?? x.key}
      onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => onPick(x)}>
      {agent && <AgentLogo agent={agent} />}<span className="ac-menu-label">{x.title}</span>{!agent && <span className="muted ac-menu-meta">{refKindName(x.kind)}</span>}
    </button>
  })
  const agentsName = refKindName('agent'), linksName = t('글에 넣을 링크', 'Links for the text')
  return (
    <div ref={box} popover="manual" className="ac-menu rf-menu" role="listbox" aria-label={t('참조 고르기', 'Pick a reference')} data-ui="붙이기 메뉴">
      {/* 부를 에이전트가 있을 때만 두 묶음으로 나눈다 (12/27 사용자 승인 시안). 링크로 넣을 것만 있으면 이름 없이 */}
      {agents.length > 0 ? <>
        <div role="group" aria-label={agentsName}><div className="t-group rf-group-h" aria-hidden>{agentsName}</div>{rows(agents, 0)}</div>
        {found.length > 0 && <div role="group" aria-label={linksName}><div className="t-group rf-group-h" aria-hidden>{linksName}</div>{rows(found, agents.length)}</div>}
      </> : rows(found, 0)}
    </div>
  )
}

/**
 * 입력란 하나에 @ · [[ 참조를 붙인다. onPick은 고른 것과 바꿀 자리를 받는다.
 * agents: @로 에이전트를 부르는 입력란이면 에이전트를 맨 위에 둔다 (에이전트 입력란의 방 사람과 같은 차례)
 * 입력란의 글 · 커서가 바뀔 때 sync, 떠날 때 close를 부르고, 키는 key가 먼저 받는다(처리했으면 true)
 */
export function useRefMenu(field: RefObject<Field | null>, onPick: (x: RefItem, at: RefAt) => void, rid?: string, agents?: boolean): { sync(): void; close(): void; key(e: KeyboardEvent): boolean; menu: ReactNode } {
  const [at, setAt] = useState<RefAt | null>(null)
  // Esc로 닫은 자리: 그 낱말을 이어 적는 동안 다시 열지 않는다
  const shut = useRef<number | null>(null)
  const handle = useRef<Handle | null>(null)
  const close = () => setAt(null)
  const sync = () => {
    const el = field.current
    const next = el && el.selectionStart === el.selectionEnd ? refAt(el.value, el.selectionStart ?? 0) : null
    if (next?.start !== shut.current) shut.current = null
    setAt((now) => (!next || shut.current !== null ? null : now && now.start === next.start && now.end === next.end && now.query === next.query ? now : next))
  }
  // Esc는 창보다 먼저 받는다: 띄운 칸(Popover)은 문서의 캡처 단계에서 Esc를 받아 적던 칸까지 닫는다 (useDismiss)
  const start = at?.start
  useEffect(() => {
    if (start === undefined) return
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || !handle.current?.items.length) return
      e.preventDefault(); e.stopPropagation()
      shut.current = start; setAt(null)
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [start])
  const pick = (x: RefItem) => { if (at) { onPick(x, at); close() } }
  const key = (e: KeyboardEvent): boolean => {
    const h = handle.current
    if (!at || !h?.items.length || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
    if (e.key === 'ArrowDown') h.move(1)
    else if (e.key === 'ArrowUp') h.move(-1)
    else if (e.key === 'Enter' || e.key === 'Tab') pick(h.items[h.hi]!)
    else return false
    e.preventDefault()
    // 창(Dialog)의 Tab 돌리기로 넘어가지 않게
    e.stopPropagation()
    return true
  }
  return { sync, close, key, menu: at && <RefMenu field={field} query={at.query} agents={agents ? agentRefs(field.current?.value.slice(at.start, at.end) ?? '') : []} rid={rid ?? hereRid()} handle={handle} onPick={pick} /> }
}
