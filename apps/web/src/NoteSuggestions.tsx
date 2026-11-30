import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { agentEditsApi, type AgentKind, type EditSuggestion } from './api'
import { AgentLogo } from './agentLogos'
import { useConceptRender } from './ConceptNotes'
import { paintHistory } from './historyPaint'
import type { RenderOptions } from './ObsidianMarkdown'
import { renderNote } from './noteRender'
import { useAgentEdits } from './projectQueries'
import { qk } from './queries'
import { mostlyRewritten, placeKey, shownHas } from './suggestionText'
import { agentName } from './taskView'
import { t } from './i18n'

/**
 * 내 문단에 대한 에이전트 고침은 제안으로 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ②).
 * 내가 마지막에 쓴 문단(git 기록)은 에이전트가 바로 바꾸지 못하고 제안으로 남는다. 노트 파일은 그대로이고,
 * 읽는 본문에서 그 문단 바로 아래에 줄 그은 글 · 새 글로 겹쳐 보인다. 「받기」를 눌러야 파일에 쓴다(내 이름 + 에이전트 Co-Authored-By로 커밋).
 * 수정 검토 화면에도 같은 카드가 모인다.
 * 개념노트도 같다 (12/1 「개념노트 초안 검토」 시안 ③): 본문의 그 문단 밑과 지식의 수정 검토(#/review)에 같은 카드. 제안의 범위(scope)는 프로젝트 id 또는 library
 */

const NAME: Record<string, string> = { claude: 'Claude', 'claude-code': 'Claude', codex: 'Codex', gemini: 'Gemini' }
const KIND: Record<string, AgentKind> = { claude: 'claude-code', 'claude-code': 'claude-code', codex: 'codex', gemini: 'gemini' }
/** 옛 배치(notes/)와 주제 폴더 경로가 섞여도 노트 폴더 이름으로 맞춘다 */
const folder = (f: string) => f.split('/').slice(-2).join('/')
/** 개념노트 제안의 범위 (GET /api/agent-edits?scope=library) */
const LIBRARY_SCOPE = 'library'

export function useNoteSuggestions(rid: string, file: string | undefined): EditSuggestion[] {
  const all = useAgentEdits(rid).data?.suggestions

  return useMemo(() => (all ?? []).filter((s) => file && s.target.kind === 'note' && (s.target.file === file || folder(s.target.file) === folder(file))), [all, file])
}

/** 개념노트 하나의 제안 (라이브러리 범위의 같은 화면 캐시) */
export function useConceptSuggestions(id: string): EditSuggestion[] {
  const all = useAgentEdits(LIBRARY_SCOPE).data?.suggestions
  return useMemo(() => (all ?? []).filter((s) => s.target.kind === 'concept' && s.target.id === id), [all, id])
}

/** 제안 카드 하나: 머리(에이전트 · 내 문단 · 이유), 겹쳐 칠한 글, 받기 · 버리기 */
export function SuggestionCard({ s, rid, options, where }: { s: EditSuggestion; rid: string; options: RenderOptions; where?: boolean }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const beforeRef = useRef<HTMLDivElement>(null)
  const afterRef = useRef<HTMLDivElement>(null)
  const beforeHtml = useMemo(() => renderNote(s.before, options), [s.before, options])
  const afterHtml = useMemo(() => renderNote(s.after, options), [s.after, options])
  // 새로 쓴 글(같은 낱말이 절반도 안 됨)은 겹쳐 칠하지 않고 바꿀 글 전체를 줄 그어 위에, 새 글을 아래에 (12/1 시안 ③)
  const whole = useMemo(() => mostlyRewritten(s.before, s.after), [s.before, s.after])
  useLayoutEffect(() => {
    if (!beforeRef.current || !afterRef.current) return
    afterRef.current.innerHTML = afterHtml
    if (whole) return
    try { paintHistory(beforeRef.current, afterRef.current, 'nh-ins ag', 'nh-del') } catch { afterRef.current.innerHTML = afterHtml }
  }, [beforeHtml, afterHtml, whole])
  const decide = async (take: boolean) => {
    setBusy(true); setFail(null)
    try {
      await agentEditsApi.decideSuggestion(s.id, take)
      // 개념노트의 제안은 어느 화면에서 받든 라이브러리 범위의 목록이다 (프로젝트 탭에서 연 개념노트 포함)
      void client.invalidateQueries({ queryKey: qk.agentEdits(s.target.kind === 'concept' ? LIBRARY_SCOPE : rid) })
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const kind = s.by ? KIND[s.by.toLowerCase()] : undefined
  return (
    <div className="ns-card" data-ui="제안" data-ui-item={s.section ?? s.title}>
      <div className="ns-head">
        {kind && <AgentLogo agent={kind} />}
        <b>{s.by ? NAME[s.by.toLowerCase()] ?? agentName(s.by) : t('에이전트', 'Agent')}</b>
        <span className="ns-tag">{t('제안 · 내 문단', 'Suggestion · your paragraph')}</span>
        {where && <span className="muted ns-where" title={s.target.kind === 'note' ? s.target.file : ''}>{s.title}{s.section ? ` › ${s.section}` : ''}</span>}
        <span className="sp" />
        <button className="btn sm" disabled={busy} data-ui="제안 버리기" onClick={() => void decide(false)}>{t('버리기', 'Discard')}</button>
        <button className="btn sm primary" disabled={busy} data-ui="제안 받기" title={t('노트 파일에 씁니다', 'Writes it into the note file')} onClick={() => void decide(true)}>{t('받기', 'Take')}</button>
      </div>
      {s.reason && <p className="ns-reason">{t('이유', 'Why')} · {s.reason}</p>}
      <div ref={beforeRef} className={whole ? 'ob-md ns-text ns-old' : 'ob-md'} hidden={!whole} dangerouslySetInnerHTML={{ __html: beforeHtml }} />
      <div ref={afterRef} className="ob-md ns-text" />
      {!s.after && <p className="muted ns-none">{t('이 문단을 지우자는 제안', 'Suggests removing this paragraph')}</p>}
      {fail && <p className="error-text">{fail}</p>}
    </div>
  )
}

/** 수정 검토 화면의 절: 그 프로젝트의 제안 모두. rid가 없으면 지식의 수정 검토(개념노트의 제안) */
export function SuggestionsSection({ list, rid }: { list: EditSuggestion[]; rid?: string }) {
  const options = useConceptRender(rid)
  if (!list.length) return null
  return (
    <section className="ae-sec" data-ui="내 문단 제안">
      <h2 className="ae-h">{t('내 문단에 대한 제안', 'Suggestions on your paragraphs')} <span className="rail-count">{list.length}</span></h2>
      <p className="muted ae-hint">{t('내가 쓴 문단이라 에이전트가 파일을 바꾸지 않았습니다. 받기를 눌러야 노트에 씁니다.', 'You wrote these paragraphs, so the agent did not change the file. Take writes it into the note.')}</p>
      {list.map((s) => <SuggestionCard key={s.id} s={s} rid={rid ?? LIBRARY_SCOPE} options={options} where />)}
    </section>
  )
}

/**
 * 읽는 본문에서 제안마다 그 문단 바로 아래에 카드를 둔다(못 찾으면 본문 맨 위). body = 본문을 그린 요소
 */
export function NoteSuggestions({ rid, file, body, options }: { rid: string; file: string; body: React.RefObject<HTMLElement | null>; options: RenderOptions }) {
  return <PlacedSuggestions list={useNoteSuggestions(rid, file)} rid={rid} body={body} options={options} />
}

/** 개념노트 본문의 제안 카드 (읽을 때만 부른다: 고치는 중에는 편집기가 본문을 가진다). body = 본문을 그린 요소 */
export function ConceptSuggestions({ id, body, options }: { id: string; body: React.RefObject<HTMLElement | null>; options: RenderOptions }) {
  return <PlacedSuggestions list={useConceptSuggestions(id)} rid={LIBRARY_SCOPE} body={body} options={options} />
}

function PlacedSuggestions({ list, rid, body, options }: { list: EditSuggestion[]; rid: string; body: React.RefObject<HTMLElement | null>; options: RenderOptions }) {
  // 제안마다 자리 표시 하나(그대로 둔다). 본문은 수식 · 그림을 그리며 다시 쓰여 끼운 자리가 빠질 수 있어, 빠지면 다시 끼운다
  const hosts = useMemo(() => new Map(list.map((s) => { const h = document.createElement('div'); h.className = 'ns-host'; return [s.id, h] as const })), [list])
  // 본문 요소의 ref는 이 컴포넌트의 레이아웃 효과보다 늦게 붙으므로(부모) 그린 뒤의 효과에서 끼운다
  useEffect(() => {
    const el = body.current
    if (!el || !hosts.size) return
    const place = () => {
      const root = el.querySelector('.ob-md') ?? el
      for (const s of list) {
        const host = hosts.get(s.id)!
        if (host.isConnected && root.contains(host)) continue
        const key = placeKey(s.before)
        const at = key ? [...root.children].find((c) => !c.classList.contains('ns-host') && shownHas(c.textContent ?? '', key)) : undefined
        if (at) at.after(host)
        else root.prepend(host)
      }
    }
    place()
    const watch = new MutationObserver(place)
    watch.observe(el, { childList: true, subtree: true })
    return () => { watch.disconnect(); hosts.forEach((h) => h.remove()) }
  }, [hosts, list, body])
  return <>{list.map((s) => createPortal(<SuggestionCard s={s} rid={rid} options={options} />, hosts.get(s.id)!, s.id))}</>
}
