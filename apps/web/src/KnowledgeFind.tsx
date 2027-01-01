import { useEffect, useRef, useState } from 'react'
import { conceptsApi, type ConceptTableRow } from './api'
import { t } from './i18n'
import { FindBox } from './parts/FindBox'
import { Group } from './PaperFind'
import { pushRecent } from './conceptRecent'
import { hitText, namedBy, openConceptHit } from './openTextHit'
import { go } from './router'
import { shortSubject } from './knowledgeRecent'

/**
 * 지식 첫 화면 찾기 칸 (11/8 16:04 질문 진행 11/9, 시안 N7ik 2절): 논문 찾기 칸(PaperFind)과 같은 찾기 칸 부품(FindBox: 42px · 움푹한 바탕 · 돋보기 · 「/」).
 * 글을 쓰면 아래에 ① 개념노트(이름 · 다른 이름이 맞는 것, 이름이 같으면 먼저) ② 본문(낱말이 모두 든 줄)을 묶어 보인다. 엔터는 첫 노트를 연다.
 */
const EACH = 5
const WAIT = 250
type Hit = { id: string; title: string; studyNote?: string; hits: { line: number; heading: string; text: string }[] }

export function KnowledgeFind() {
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState<{ q: string; names: ConceptTableRow[]; total: number; body: Hit[] } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const q = value.trim()
  const ready = q.length >= 2

  useEffect(() => {
    if (!ready) { setFound(null); return }
    let live = true
    const timer = setTimeout(() => {
      Promise.all([conceptsApi.list({ q, limit: EACH }), conceptsApi.search(q, EACH * 2)])
        .then(([l, b]) => { if (live) setFound({ q, names: l.items, total: l.total, body: b }) })
        .catch(() => { if (live) setFound({ q, names: [], total: 0, body: [] }) })
    }, WAIT)
    return () => { live = false; clearTimeout(timer) }
  }, [q, ready])

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!(e.target instanceof Node) || !box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])

  const now = found?.q === q ? found : null
  // 공부 노트는 지식에 나오지 않는다 (명세 175)
  const inText = (now?.body ?? []).filter((b) => b.hits.length > 0 && !b.studyNote)
  // 목록은 본문에서만 맞은 노트도 준다: 그런 노트는 본문 묶음에 맞은 줄과 함께 보인다. 이름이 맞은 노트가 먼저 오므로, 섞여 있으면 이름이 맞은 노트는 이것이 전부다
  const names = (now?.names ?? []).filter((n) => namedBy(n, q) || !inText.some((b) => b.id === n.id))
  const named = new Set(names.map((n) => n.id))
  const total = names.length < (now?.names.length ?? 0) ? names.length : now?.total ?? 0
  const body = inText.filter((b) => !named.has(b.id)).slice(0, EACH)
  /** 본문에서 찾은 노트(hit)는 그 줄로 연다 */
  const openNote = (id: string, hit?: Hit['hits'][number]) => { setOpen(false); setValue(''); pushRecent(id); if (hit) openConceptHit(id, hit, q); else go({ page: 'library', topic: id }) }

  return (
    <div className="pf kf" ref={box} data-ui="지식 찾기">
      <FindBox ref={input} value={value} placeholder={t('개념 이름 · 다른 이름 · 본문', 'Concept name · alias · text')} aria-label={t('지식 찾기', 'Search knowledge')}
        onChange={(e) => { setValue(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { setOpen(false); input.current?.blur() }
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) { const name = names[0], text = body[0]; if (name) { e.preventDefault(); openNote(name.id) } else if (text) { e.preventDefault(); openNote(text.id, text.hits[0]) } }
        }} />
      {open && ready && (
        <div className="pf-pop" data-ui="찾기 결과">
          {!now ? <p className="pf-wait">{t('찾는 중…', 'Searching…')}</p> : <>
            <Group title={t('개념노트', 'Concept notes')} n={total}>
              {names.map((n) => (
                <button key={n.id} className="pf-row" onClick={() => openNote(n.id)}>
                  <span className="pf-title">{n.title}</span>
                  <span className="pf-meta">{[shortSubject(n.subject), n.aliases.length ? n.aliases.slice(0, 3).join(', ') : ''].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
            </Group>
            <Group title={t('본문', 'In the text')} n={body.length}>
              {body.map((b) => (
                <button key={b.id} className="pf-row" onClick={() => openNote(b.id, b.hits[0])}>
                  <span className="pf-title">{b.title}{b.hits[0]?.heading ? ` › ${b.hits[0].heading}` : ''}</span>
                  <span className="pf-meta">{hitText(b.hits[0]?.text ?? '')}</span>
                </button>
              ))}
            </Group>
          </>}
        </div>
      )}
    </div>
  )
}
