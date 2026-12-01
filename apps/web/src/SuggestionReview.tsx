import { LIBRARY_RID } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { agentEditsApi, type EditSuggestion } from './api'
import { Card, CardAct, CardActions, CardLabel, CardTurn } from './Card'
import { backend, bumpPending, load, noteTarget, type CommentTarget } from './Comments'
import { conceptTarget } from './ConceptRecords'
import { useConceptRender } from './ConceptNotes'
import { ComposeBox } from './Conversation'
import { Icon } from './icons'
import { MoreMenu } from './MoreMenu'
import { AgentTag } from './NameTag'
import { openRight } from './noteScreen'
import type { RenderOptions } from './ObsidianMarkdown'
import { renderNote } from './noteRender'
import { qk } from './queries'
import { closeSuggestionReview, useSuggestionReview } from './suggestionView'
import { draftMap } from './unsent'
import { t } from './i18n'

/** 개념노트 제안의 범위 (GET /api/agent-edits?scope=library) */
export const LIBRARY_SCOPE = 'library'

/** 적다 만 의견 (제안 id → 글): 칸을 닫거나 다른 문서로 가도 남고, 저절로 하는 새로 고침이 지우지 않는다 (unsent.ts) */
const opinions = draftMap<string>()

/** 의견을 남길 기록 대상: 개념노트는 라이브러리의 concept-<id>, 노트는 그 프로젝트의 노트 기록. 기록을 붙이지 않는 노트는 null */
function recordPlace(s: EditSuggestion): { rid: string; target: CommentTarget } | null {
  if (s.target.kind === 'concept') return { rid: LIBRARY_RID, target: conceptTarget(s.target.id, s.title) }
  const target = noteTarget(s.target.file, s.title)
  return target && { rid: s.target.rid, target }
}

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/**
 * 제안의 판단 카드 (12/1 「카드 통일」 다 갈래, 시안 8절): 내가 쓴 문단을 에이전트가 바꾸자고 한 것 하나.
 * 상단줄 = 차례 점 · 「제안 n」 · 덧붙임(내 문단, 모아 보는 화면에서는 문서 › 절) … 의견 보내기 · 받기 · ⋯(버리기).
 * 본문줄 = 바뀐 줄 둘: − 바꿀 글(분홍 칠, 빨강 기호) · + 새 글(초록 칠, 청록 기호). 하단줄 = 쓴 에이전트 · 이유 · 시각.
 * 받기를 눌러야 파일에 쓴다(내 이름 + 에이전트 Co-Authored-By로 커밋). 의견 보내기는 그 문단에 질문 기록을 남긴다(제안은 그대로 기다린다).
 * n이 없으면(수정 검토 화면 · 기록 안처럼 본문과 떨어진 곳) 번호 없이 「제안」
 */
export function SuggestionCard({ s, rid, options, n, where, wide, on, cardRef }: {
  s: EditSuggestion; rid: string; options: RenderOptions
  n?: number; where?: boolean; wide?: boolean; on?: boolean; cardRef?: (el: HTMLElement | null) => void
}) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [opinion, setOpinion] = useState<string | null>(() => opinions.get(s.id) ?? null)
  const [sent, setSent] = useState(false)
  const beforeHtml = useMemo(() => renderNote(s.before, options), [s.before, options])
  const afterHtml = useMemo(() => renderNote(s.after, options), [s.after, options])
  const place = useMemo(() => recordPlace(s), [s])
  const write = (text: string | null) => { if (text) opinions.set(s.id, text); else opinions.delete(s.id); setOpinion(text) }
  const decide = async (take: boolean) => {
    setBusy(true); setFail(null)
    try {
      await agentEditsApi.decideSuggestion(s.id, take)
      opinions.delete(s.id)
      // 개념노트의 제안은 어느 화면에서 받든 라이브러리 범위의 목록이다 (프로젝트 탭에서 연 개념노트 포함)
      void client.invalidateQueries({ queryKey: qk.agentEdits(s.target.kind === 'concept' ? LIBRARY_SCOPE : rid) })
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const send = async () => {
    const text = opinion?.trim()
    if (!text || !place) return
    setBusy(true); setFail(null)
    try {
      // 기록 파일에 쓰는 글은 한국어 그대로다 (읽는 코드가 한국어로 찾는다)
      const body = s.after ? `${text}\n\n(이 문단을 다음 글로 바꾸자는 에이전트 제안에 대한 의견입니다.)\n${s.after}` : `${text}\n\n(이 문단을 지우자는 에이전트 제안에 대한 의견입니다.)`
      await backend(place.rid).add(place.target.target, { kind: '질문', title: place.target.title, source: place.target.source, ...(s.before && { quote: s.before }), text: body })
      void load(place.rid, place.target.target, true)
      bumpPending()
      write(null); setSent(true)
    } catch (e) { setFail(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const label = n ? t(`제안 ${n}`, `Suggestion ${n}`) : t('제안', 'Suggestion')
  return (
    <Card kind="suggest" wide={wide} on={on} ref={cardRef} className="ns-card" data-ui="제안" data-ui-item={s.section ?? s.title}
      top={<>
        <CardTurn />
        <CardLabel>{label}</CardLabel>
        {where
          ? <span className="kcard-m" title={s.target.kind === 'note' ? s.target.file : undefined}>{s.title}{s.section ? ` › ${s.section}` : ''}</span>
          : <span className="kcard-m">{t('내 문단', 'Your paragraph')}</span>}
        <CardActions>
          {place && <CardAct icon={Icon.comment} label={t('의견 보내기', 'Send comment')} data-ui="제안 의견" aria-expanded={opinion !== null} disabled={busy}
            tip={t('의견 보내기: 이 문단의 기록(질문)으로 남김', 'Send comment: saved as a question record on this paragraph')} onClick={() => { setSent(false); setOpinion(opinion === null ? opinions.get(s.id) ?? '' : null) }} />}
          <CardAct icon={Icon.approve} label={t('받기', 'Take')} data-ui="제안 받기" disabled={busy} tip={t('받기: 이 글을 파일에 씁니다', 'Take: writes this text into the file')} onClick={() => void decide(true)} />
          <MoreMenu small items={[{ label: t('버리기', 'Discard'), ui: '제안 버리기', disabled: busy, onClick: () => void decide(false) }]} />
        </CardActions>
      </>}
      bottom={<>
        <span className="record-by">{s.by ? <AgentTag by={s.by} /> : t('에이전트', 'Agent')}</span>
        {s.reason && <span className="ns-why">{s.reason}</span>}
        <span className="kcard-when">{when(s.at)}</span>
      </>}>
      <div className="kcard-diff" data-ui="제안 바뀐 줄">
        {s.before && <div className="kcard-diff-del"><span className="kcard-diff-sign" role="img" aria-label={t('바꿀 글', 'Text to replace')}>−</span><div className="ob-md ns-text" dangerouslySetInnerHTML={{ __html: beforeHtml }} /></div>}
        {s.after
          ? <div className="kcard-diff-add"><span className="kcard-diff-sign" role="img" aria-label={t('새 글', 'New text')}>+</span><div className="ob-md ns-text" dangerouslySetInnerHTML={{ __html: afterHtml }} /></div>
          : <p className="muted ns-none">{t('이 문단을 지우자는 제안', 'Suggests removing this paragraph')}</p>}
      </div>
      {opinion !== null && <div className="ns-opinion" data-ui="제안 의견 칸">
        <ComposeBox value={opinion} onChange={(v) => write(v)} focus placeholder={t('이 제안에 대한 의견', 'Your comment on this suggestion')}
          send={{ onSend: () => void send(), disabled: busy || !opinion.trim() }} />
      </div>}
      {sent && <p className="t-meta ns-sent">{t('의견을 이 문서의 기록(질문)으로 남겼습니다. 제안은 그대로 기다립니다.', 'Saved your comment as a question record on this document. The suggestion still waits.')} <button type="button" className="a" onClick={() => openRight('records')}>{t('기록 보기', 'Open records')} ›</button></p>}
      {fail && <p className="error-text">{fail}</p>}
    </Card>
  )
}

/** 「수정 검토」 보기에 지금 보일 제안: 본문이 알린 차례대로. 보기가 꺼져 있거나 남은 제안이 없으면 빈 목록 */
export function useReviewCards(): { cards: EditSuggestion[]; order: string[]; focus: string | null; nonce: number; scope: string } {
  const review = useSuggestionReview()
  const scope = review.doc?.scope ?? ''
  // 보기가 켜져 있을 때만 받는다 (오른쪽 사이드바는 어느 화면에나 있다). 본문과 같은 화면 캐시
  const all = useQuery({ queryKey: qk.agentEdits(scope), queryFn: () => agentEditsApi.list(scope), enabled: review.on && !!scope }).data?.suggestions
  const cards = useMemo(() => {
    if (!review.on || !review.doc || !all) return []
    const order = review.doc.order
    return all.filter((s) => order.includes(s.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  }, [review.on, review.doc, all])
  // 마지막 제안을 받거나 버렸으면 보기를 끈다 (정보 칸으로 돌아간다)
  useEffect(() => { if (review.on && all && !cards.length) closeSuggestionReview() }, [review.on, all, cards.length])
  return { cards, order: review.doc?.order ?? [], focus: review.focus, nonce: review.nonce, scope }
}

/** 오른쪽 사이드바의 「수정 검토」 보기: 그 문서의 제안을 판단 카드로 차례대로. 누른 제안의 카드로 가서 고른 바탕으로 보인다 */
export function SuggestionReviewPane({ cards, order, focus, nonce, scope }: ReturnType<typeof useReviewCards>) {
  const options = useConceptRender(scope === LIBRARY_SCOPE ? undefined : scope)
  const els = useRef(new Map<string, HTMLElement>())
  useEffect(() => { if (focus) els.current.get(focus)?.scrollIntoView({ block: 'nearest' }) }, [focus, nonce])
  return (
    <div className="rs-scroll ns-pane" data-ui="제안 검토 칸">
      {cards.map((s) => <SuggestionCard key={s.id} s={s} rid={scope} options={options} n={order.indexOf(s.id) + 1} on={s.id === focus}
        cardRef={(el) => { if (el) els.current.set(s.id, el); else els.current.delete(s.id) }} />)}
    </div>
  )
}
