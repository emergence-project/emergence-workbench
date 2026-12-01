import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SendArea } from './SendArea'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { AboutPart } from './aboutContent'
import { sectionAnchor } from './aboutContent'
import { checkKey, checkRecord, lastPr, okDate, prsSince, putAboutChecks, useAboutChecks } from './aboutChecks'
import { aboutChanges, api, setAboutCheck, type AboutChecks } from './api'
import { sentNotes, sentTarget, type SentNote } from './aboutSent'
import { shown, t } from './i18n'
import { Icon } from './icons'
import { href } from './router'
import { HistoryButton } from './NoteHistory'
import { qk } from './queries'

/**
 * 소개 오른쪽 사이드바 (11/20 시안 2 · 3절, 「시안대로 구현하자」): 기본정보(AboutInfo.tsx, 11/30)와 보기 「이력 · 수정」. 11/24부터 앱 오른쪽 사이드바의 정보 갈래 (에이전트 갈래와 한 칸).
 * 이력은 (절, 업데이트)마다 카드 하나: 첫 줄 #번호 · 날짜 · 절과 오른쪽 승인 · 의견 보내기(11/30, 피드백 화면과 같은 이름. 그 전 맞아요 · 고칠 점, 11/20 전 「답하기」), 다음 줄 제목 전문 (11/20 시안 3절 안 C: 표가 좁아
 * 이력을 두 칸의 오른쪽 칸에 띄운다). 카드를 누르면 본문이 그 절로 가고 그 업데이트가 바꾼 문장에 하이라이트가 붙으며, 카드 아래에 바꾼 것 요약이 펼쳐진다.
 * 예전(11/16–11/19)에는 본문 위 「이 쪽의 확인 항목」 상자와 업데이트마다 한 줄인 목록이 같은 업데이트를 두 번 보였다.
 */
export interface HistoryRow { n: number; sec: number; date: string; title: string; ok?: string; todo: boolean; ask?: string }

/** 이 쪽의 이력 줄: (절, 업데이트)마다 한 줄. 최근이 위, 같은 업데이트는 절 차례 */
export function historyRows(part: AboutPart, checks: Pick<AboutChecks, 'enabled' | 'exists' | 'sections' | 'prDates' | 'prTitles'>): HistoryRow[] {
  const secs = part.sections ?? []
  const rows: HistoryRow[] = []
  secs.forEach((sec, i) => {
    const rec = checkRecord(checks.sections, part, sec, sectionAnchor(sec, i))
    const todo = checks.enabled && checks.exists ? prsSince(sec, rec) : []
    // 에이전트의 물음은 그 절의 확인하지 않은 줄 가운데 가장 최근 것 아래에 한 번
    const askAt = sec.ask && todo.length ? Math.max(...todo) : undefined
    for (const n of sec.prs ?? []) {
      const ok = okDate(rec, n)
      rows.push({ n, sec: i, date: checks.prDates[n] ?? '', title: checks.prTitles[n] ?? '', ...(ok !== undefined && { ok }), todo: todo.includes(n), ...(askAt === n && { ask: sec.ask }) })
    }
  })
  return rows.sort((a, b) => (a.date === b.date ? b.n - a.n || a.sec - b.sec : a.date < b.date ? 1 : -1))
}

const shortDate = (d: string) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d); return m ? `${Number(m[1])}/${Number(m[2])}` : '' }

/** 정보 칸의 보기: 기본정보(기본) · 이력(머리줄 시계) · 수정(머리줄 연필) */
export type SideTab = 'info' | 'history' | 'fix'
export interface Picked { n: number; sec: number }

/** 앱 오른쪽 사이드바의 정보 갈래에 들어가는 몸 (AboutPage가 InfoOrAgent 안에 둔다. 여닫기는 상단바 단추와 오른쪽 레일의 정보 단추) */
export function AboutSide({ part, tab, onTab, picked, onPick, info, fix }: {
  part: AboutPart; tab: SideTab; onTab(v: SideTab): void; picked: Picked | null; onPick(v: Picked | null): void; info: ReactNode; fix: ReactNode
}) {
  return (
    <>
      {/* 머리줄 (11/28 틀): 왼쪽에 칸 이름 「정보」, 오른쪽에 켜고 끄는 보기 단추 둘(이력 시계 · 수정 연필). 둘 다 끄면 지금 절의 기본정보 (11/30, 노트 정보 칸과 같은 단추).
          그 전(11/29)에는 이력 · 수정 두 탭이었다 */}
      <div className="rs-head rs-name" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{t('정보', 'Info')}</span>
        <div className="side-head-views" role="group" aria-label={t('소개 사이드바 갈래', 'About sidebar view')} data-ui="소개 사이드바 갈래">
          <HistoryButton on={tab === 'history'} onChange={(on) => onTab(on ? 'history' : 'info')} />
          {/* 소개 절은 그 자리에서 고치지 않고 고친 글을 보낸다: 연필 그대로, 툴팁만 그 뜻으로 (11/30 결정 8b) */}
          <button className={`icon-btn${tab === 'fix' ? ' on' : ''}`} aria-pressed={tab === 'fix'} data-tip={t('수정 — 고친 글을 보냄', 'Edit — send your edited text')}
            aria-label={t('수정', 'Edit')} onClick={() => onTab(tab === 'fix' ? 'info' : 'fix')}>{Icon.pencil}</button>
        </div>
      </div>
      <div className={`rs-scroll${tab === 'info' ? '' : ' rs-pad'}`}>
        {tab === 'history' ? <HistoryTable part={part} picked={picked} onPick={onPick} /> : tab === 'fix' ? fix : info}
      </div>
    </>
  )
}

function HistoryTable({ part, picked, onPick }: { part: AboutPart; picked: Picked | null; onPick(v: Picked | null): void }) {
  const checks = useAboutChecks()
  const rows = historyRows(part, checks)
  const secs = part.sections ?? []
  const [error, setError] = useState('')
  // 펼친 의견 칸: 카드 전체(line 없음) 또는 요약의 한 줄
  const [draft, setDraft] = useState<FixAt | null>(null)
  // 보낸 의견은 피드백 기록에서 읽어 카드 아래에 남긴다(새로 열어도, 처리 상태와 함께. 11/30 피드백 10:12 시안 1절 안 B)
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll(), enabled: checks.enabled })
  const client = useQueryClient()
  const notesOf = (r: HistoryRow) => sentNotes(all.data?.entries ?? [], sentTarget(part.ui ?? part.title, secs[r.sec]!.ui ?? secs[r.sec]!.title), r.n)
  const on = useRef<HTMLLIElement>(null)
  useEffect(() => { on.current?.scrollIntoView({ block: 'nearest' }) }, [picked?.n, picked?.sec])
  if (!rows.length) return <p className="muted">{t('이 쪽을 고친 업데이트가 아직 없습니다', 'No update has changed this page yet')}</p>
  const confirm = async (r: HistoryRow) => {
    const sec = secs[r.sec]!
    const key = checkKey(part, sectionAnchor(sec, r.sec))
    // 이 줄이 그 절의 마지막 남은 줄이면 절 전체를 확인함으로(고쳐 보낸 표시도 지움), 아니면 이 줄만
    const left = prsSince(sec, checkRecord(checks.sections, part, sec, sectionAnchor(sec, r.sec))).filter((n) => n !== r.n)
    setError('')
    try { putAboutChecks(await setAboutCheck(left.length ? { key, action: 'ok', pr: r.n } : { key, action: 'check', pr: lastPr(sec) })) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const send = async (r: HistoryRow, at: FixAt, text: string) => {
    const sec = secs[r.sec]!
    const quote = at.line
    setError('')
    try {
      await api.addFeedback({
        kind: '미분류', target: sentTarget(part.ui ?? part.title, sec.ui ?? sec.title), route: location.hash.slice(1) || undefined,
        snippet: (quote ?? `#${r.n} ${r.title}`).slice(0, 120),
        text: quote
          ? `소개 이력의 업데이트 #${r.n}(${r.title})이 바꾼 것 가운데 한 문장에 답함 (${sec.ui ?? sec.title}).\n\n문장: ${quote}\n\n고칠 점: ${text}`
          : `소개 이력의 업데이트 #${r.n}(${r.title})에 답함 (${sec.ui ?? sec.title}).\n\n질문: ${r.ask ?? '이 업데이트가 바꾼 것이 맞는지'}\n\n답: ${text}`,
      })
      setDraft(null)
      void client.invalidateQueries({ queryKey: qk.feedbackAll })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const pick = (r: HistoryRow) => onPick(picked?.n === r.n && picked.sec === r.sec ? null : { n: r.n, sec: r.sec })
  return (
    <>
      {error && <p className="muted">{error}</p>}
      <ol className="about-hist" data-ui="이력 표">
        {rows.map((r) => {
          const open = picked?.n === r.n && picked.sec === r.sec
          const canFix = checks.enabled && r.ok === undefined
          const whole: FixAt = { n: r.n, sec: r.sec }
          const toggle = (at: FixAt) => setDraft(draft && fixKey(draft) === fixKey(at) ? null : at)
          const notes = notesOf(r)
          const sent = new Set(notes.flatMap((s) => (s.line ? [s.line] : [])))
          return (
            <li key={`${r.n}-${r.sec}`} ref={open ? on : undefined} className={`about-hist-row${open ? ' on' : ''}`} data-ui="고친 업데이트" data-ui-item={`#${r.n}`}
              tabIndex={0} aria-expanded={open} onClick={() => pick(r)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(r) } }}>
              <div className="about-hist-top">
                {/* 확인 전 카드는 옅은 주황 점 (11/30 시안 H-2: 카드의 옅은 주황 바탕을 뺌) */}
                {r.todo && <span className="turn-dot pale" role="img" aria-label={t('확인 전', 'Not reviewed')} title={t('확인 전', 'Not reviewed')} />}
                <a className="a about-hist-pr" href={href({ page: 'settings', part: 'update', pr: r.n })} onClick={(e) => e.stopPropagation()}
                  title={t('이 업데이트를 설정 › 업데이트 이력에서 봅니다', 'See this update in Settings › Update history')}>#{r.n}</a>
                <span className="muted">{[shortDate(r.date), secs[r.sec]!.title].filter(Boolean).join(' · ')}</span>
                <span className="sp" />
                <span className="about-hist-act" onClick={(e) => e.stopPropagation()}>
                  {r.ok !== undefined ? <span className="about-hist-ok" data-ui="확인함"><i className="mark-ico" aria-hidden>{Icon.check}</i>{t(`승인함 ${shortDate(r.ok)}`, `Approved ${shortDate(r.ok)}`)}</span>
                    : checks.enabled && <>
                      <button className="btn sm" data-ui="맞아요" data-tip={t('이 업데이트가 맞다고 승인 (확인함으로)', 'Approve this update (mark it reviewed)')} onClick={() => void confirm(r)}>{Icon.check} {t('승인', 'Approve')}</button>
                      <button className="btn sm" data-ui="고칠 점" aria-expanded={draft !== null && fixKey(draft) === fixKey(whole)} data-tip={t('이 업데이트에 의견을 카드 아래에 적어 피드백으로', 'Write a comment on this update below the card, sent as feedback')} onClick={() => toggle(whole)}>{Icon.comment} {t('의견 보내기', 'Comment')}</button>
                    </>}
                </span>
              </div>
              <div className="about-hist-what">{r.title}</div>
              {r.ask && <div className="about-hist-ask"><span className="turn-dot" aria-hidden />{r.ask}</div>}
              {open && <div className="about-hist-more"><ChangeSummary n={r.n} title={r.title} fix={canFix ? { draft, sent, toggle, send: (at, v) => send(r, at, v), sec: r.sec } : undefined} /></div>}
              {notes.length > 0 && <SentNotes notes={notes} />}
              {draft && fixKey(draft) === fixKey(whole) && <FixBox label={r.ask ?? t('이 업데이트에 대한 의견', 'Your comment on this update')} onSend={(v) => send(r, whole, v)} onClose={() => setDraft(null)} />}
            </li>
          )
        })}
      </ol>
    </>
  )
}

/** 의견을 적는 자리: 카드 전체(line 없음) 또는 바뀐 것 요약의 한 문장 */
interface FixAt { n: number; sec: number; line?: string }
const fixKey = (a: FixAt) => `${a.n}-${a.sec}-${a.line ?? ''}`
interface FixProps { draft: FixAt | null; sent: ReadonlySet<string>; toggle(at: FixAt): void; send(at: FixAt, text: string): Promise<void>; sec: number }

/**
 * 창 대신 그 자리 바로 아래에 펼치는 고칠 점 칸 (11/20 피드백 「문장 단위로 … 바로 아래에 펼쳐지면서」, 시안 about-hist-inline-comment).
 * ⌘↵ 보내기 · Esc 닫기. 카드를 누르면 접히므로 칸 안의 누름은 카드로 올리지 않는다.
 */
function FixBox({ quote, label, onSend, onClose }: { quote?: string; label: string; onSend(v: string): Promise<void>; onClose(): void }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => { if (!v.trim() || busy) return; setBusy(true); try { await onSend(v.trim()) } finally { setBusy(false) } }
  return (
    <div className="about-hist-box" data-ui="고칠 점 칸" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {quote && <div className="about-hist-quote">{quote}</div>}
      <SendArea rows={2} autoFocus aria-label={label} placeholder={quote ? t('이 문장에 의견', 'Comment on this sentence') : label} value={v} onChange={(e) => setV(e.target.value)} onSend={() => void go()}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }} />
      <div className="about-hist-box-bar">
        <span className="muted">{t('⌘↵ 보내기 · Esc 닫기', '⌘↵ send · Esc close')}</span>
        <span className="sp" />
        <button className="btn sm" onClick={onClose}>{t('취소', 'Cancel')}</button>
        <button className="btn sm primary" disabled={!v.trim() || busy} onClick={() => void go()}>{t('보내기', 'Send')}</button>
      </div>
    </div>
  )
}

/**
 * 카드 아래 「보낸 의견 n」: 의견마다 한 줄(문장에 보낸 것은 그 문장을 앞에), 처리 상태 태그, 피드백 화면의 그 항목으로 가는 링크.
 * 답이 와서 내 차례면 줄 앞에 주황 점 (11/30 피드백 10:12 시안 1절 안 B).
 */
function SentNotes({ notes }: { notes: SentNote[] }) {
  return (
    <div className="about-hist-sent" data-ui="보낸 고칠 점" onClick={(e) => e.stopPropagation()}>
      <div className="muted">{t(`보낸 의견 ${notes.length}`, `${notes.length} sent`)}</div>
      {notes.map((s) => (
        <div key={s.key} className="about-hist-sent-row">
          {s.mine && <span className="turn-dot" title={t('내 차례', 'Your turn')} />}
          <span className="about-hist-sent-t" title={s.line ? `${s.line}\n→ ${s.text}` : s.text}>{s.line && <span className="muted">「{s.line}」 </span>}{s.text}</span>
          <span className="tag">{shown(s.state)}</span>
          <a className="a" href={href({ page: 'feedback', key: s.key })}>{t('피드백에서 보기 ›', 'See in Feedback ›')}</a>
        </div>
      ))}
    </div>
  )
}

/** 요약의 머리 줄 (커밋 본문의 전 · 후, 서버가 Before · After를 바꿔 둔다): 목록 줄이 아니라 작은 머리말로 */
const isHead = (l: string) => l === '전' || l === '후'

/** 줄 아래에 펼치는 것: 커밋에 적은 바꾼 것 요약. 확인하지 않은 업데이트면 줄마다 💬로 그 문장 바로 아래에 의견을 적는다 */
function ChangeSummary({ n, title, fix }: { n: number; title: string; fix?: FixProps }) {
  const q = useAboutChanges(n)
  const lines = (q.data?.summary ?? []).filter((l) => !l.endsWith(title) && !title.endsWith(l))
  // 머리말(전 · 후)마다 목록을 끊는다
  const groups: { head?: string; items: string[] }[] = []
  for (const l of lines) {
    if (isHead(l)) groups.push({ head: l, items: [] })
    else {
      if (!groups.length) groups.push({ items: [] })
      groups.at(-1)!.items.push(l)
    }
  }
  return (
    <div data-ui="바뀐 것 요약">
      {/* 제목 전문은 펼친 줄의 「바뀐 것」 칸에 보이므로 요약에서는 같은 줄을 뺀다 */}
      {groups.map((g, gi) => (
        <div key={gi}>
          {g.head && <div className="about-hist-head">{g.head === '전' ? t('전', 'Before') : t('후', 'After')}</div>}
          {g.items.length > 0 && <ul>{g.items.map((l, i) => {
            const at: FixAt = { n, sec: fix?.sec ?? 0, line: l }
            const k = fixKey(at)
            const editing = fix?.draft && fixKey(fix.draft) === k
            return (
              <li key={i} className={`${fix ? 'fixable' : ''}${editing ? ' on' : ''}${fix?.sent.has(l) ? ' sent' : ''}`}>
                <span className="about-hist-line">
                  {l}
                  {fix && <button className="icon-btn sm about-hist-c" data-ui="문장 고칠 점" aria-label={t('이 문장에 의견', 'Comment on this sentence')} data-tip={t('이 문장에 의견', 'Comment on this sentence')}
                    aria-expanded={!!editing} onClick={(e) => { e.stopPropagation(); fix.toggle(at) }}>{Icon.comment}</button>}
                </span>
                {editing && <FixBox quote={l} label={t('이 문장에 의견', 'Comment on this sentence')} onSend={(v) => fix.send(at, v)} onClose={() => fix.toggle(at)} />}
              </li>
            )
          })}</ul>}
        </div>
      ))}
      {q.data && !q.data.sentences.length && <p className="muted">{t('이 업데이트는 소개 글의 문장을 바꾸지 않았습니다 (그림 · 표 모양 · 업데이트 번호만)', 'This update did not change sentences of the text (only figures, table shape or update numbers)')}</p>}
    </div>
  )
}

export const useAboutChanges = (n: number | undefined) =>
  useQuery({ queryKey: ['about-changes', n], queryFn: () => aboutChanges(n!), enabled: n !== undefined, staleTime: Infinity })

/**
 * 업데이트가 바꾼 문장에 하이라이트 (CSS Custom Highlight, 본문을 고치지 않는다). 소스의 태그 자리와 화면의 띄어쓰기가 달라 빈칸을 빼고 맞춘다.
 * 찾은 수를 돌려준다. 하이라이트를 못 쓰는 브라우저는 0.
 */
export function markChanges(root: HTMLElement | null, sentences: string[]): number {
  const reg = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : undefined
  reg?.delete('about-change')
  if (!root || !sentences.length || !reg || typeof Highlight === 'undefined') return 0
  const map: [Text, number][] = []
  let flat = ''
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (!(node instanceof Text)) continue
    for (let i = 0; i < node.data.length; i++) if (!/\s/.test(node.data[i]!)) { flat += node.data[i]; map.push([node, i]) }
  }
  const ranges = findSpans(flat, sentences).map(([a, b]) => {
    const r = document.createRange()
    r.setStart(map[a]![0], map[a]![1])
    r.setEnd(map[b - 1]![0], map[b - 1]![1] + 1)
    return r
  })
  if (!ranges.length) return 0
  reg.set('about-change', new Highlight(...ranges))
  ranges[0]!.startContainer.parentElement?.scrollIntoView({ block: 'center' })
  return ranges.length
}

/** 빈칸을 뺀 본문 글에서 문장(빈칸을 뺀)이 놓인 자리들 [시작, 끝) */
export function findSpans(flat: string, sentences: string[]): [number, number][] {
  const out: [number, number][] = []
  for (const s of sentences) {
    const key = s.replace(/\s+/g, '')
    if (key.length < 6) continue
    for (let at = flat.indexOf(key); at >= 0; at = flat.indexOf(key, at + key.length)) out.push([at, at + key.length])
  }
  return out
}
