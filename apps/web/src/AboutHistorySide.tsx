import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Card, CardAct, CardActions, cardClass, CardLabel, CardNum, CardTitle, CardTurn } from './parts/Card'
import { useSeen } from './DocCard'
import { SendArea } from './parts/SendArea'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { AboutPart } from './aboutContent'
import { sectionAnchor } from './about/places'
import { checkKey, checkRecord, lastPr, okDate, prsSince, putAboutChecks, useAboutChecks } from './aboutChecks'
import { aboutChanges, api, setAboutCheck, type AboutChanges, type AboutChecks } from './api'
import { sentNotes, sentTarget, type SentNote } from './aboutSent'
import { shown, t } from './i18n'
import { Icon } from './icons'
import { href } from './router'
import { HistoryButton } from './NoteHistory'
import { qk } from './queries'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'

/**
 * 소개 오른쪽 사이드바 (11/20 시안 2 · 3절, 「시안대로 구현하자」): 기본정보(AboutInfo.tsx, 11/30)와 보기 「이력 · 수정」. 11/24부터 앱 오른쪽 사이드바의 정보 갈래 (에이전트 갈래와 한 칸).
 * 이력은 (절, 업데이트)마다 이력 카드 하나 (12/1 카드 통일 가-2b, 문서 편집 이력과 같은 틀 Card.tsx):
 * 상단줄 = 확인 전 점 · 업데이트 제목 한 줄 · 오른쪽 의견 보내기 · 승인(아이콘), 본문줄 = 바꾼 것 두세 줄과 「전후 보기 ›」, 하단줄 = 날짜 · 절 · (승인함) · 번호 하나(#PR, 커밋은 툴팁).
 * 카드나 「전후 보기 ›」를 누르면 본문이 그 절로 가고 그 업데이트가 바꾼 문장에 하이라이트가 붙으며, 본문줄이 요약 전체(전 · 후)로 펼쳐진다.
 * 확인 전 카드만 바로 보이고, 확인한 것은 맨 아래 「확인한 것 n」에 업데이트마다 한 줄로 접는다 (12/22 피드백 18:14).
 * 그 전(11/20 시안 3절 안 C – 11/30)에는 첫 줄에 #번호 · 날짜 · 절과 글 단추 승인 · 의견 보내기, 다음 줄에 제목 전문이었다.
 * 예전(11/16–11/19)에는 본문 위 「이 쪽의 확인 항목」 상자와 업데이트마다 한 줄인 목록이 같은 업데이트를 두 번 보였다.
 */
export interface HistoryRow { n: number; sec: number; date: string; title: string; ok?: string; todo: boolean; ask?: string }

/** 요약의 머리 줄 (커밋 본문의 전 · 후, 서버가 Before · After를 바꿔 둔다): 목록 줄이 아니라 작은 머리말로 */
const isHead = (l: string) => l === '전' || l === '후'

/** 접힌 카드의 본문줄: 요약에서 「후」 아래 줄(없으면 머리말을 뺀 줄)의 앞 셋. 제목과 같은 줄은 뺀다 */
export function briefLines(summary: string[], title: string, max = 3): string[] {
  const lines = summary.filter((l) => !l.endsWith(title) && !title.endsWith(l))
  const after = lines.lastIndexOf('후')
  const from = after >= 0 && lines.slice(after + 1).some((l) => !isHead(l)) ? lines.slice(after + 1) : lines
  return from.filter((l) => !isHead(l)).slice(0, max)
}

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

/** 확인한 업데이트 한 줄: 절 여럿을 고쳤으면 rows가 여럿 */
export interface DoneUpdate { n: number; date: string; title: string; rows: HistoryRow[] }

/**
 * 확인한 이력 (12/22 피드백 18:14, 시안 about-history-fold): 업데이트마다 한 줄로 모으고, 지난달까지의 것은 달마다 묶는다. 지우지 않는다.
 * 날짜를 모르는 것은 묶을 달이 없어 바로 보이는 쪽(recent)에 둔다. thisMonth는 YYYY-MM.
 */
export function doneUpdates(rows: HistoryRow[], thisMonth: string): { recent: DoneUpdate[]; months: { month: string; list: DoneUpdate[] }[]; count: number } {
  const byN = new Map<number, DoneUpdate>()
  for (const r of rows) {
    if (r.ok === undefined) continue
    const u = byN.get(r.n)
    if (u) u.rows.push(r)
    else byN.set(r.n, { n: r.n, date: r.date, title: r.title, rows: [r] })
  }
  const recent: DoneUpdate[] = []
  const months = new Map<string, DoneUpdate[]>()
  for (const u of byN.values()) {
    const month = u.date.slice(0, 7)
    if (!month || month >= thisMonth) recent.push(u)
    else months.set(month, [...(months.get(month) ?? []), u])
  }
  return { recent, months: [...months].map(([month, list]) => ({ month, list })), count: byN.size }
}

const monthNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthName = (m: string) => { const [y, mo] = m.split('-'); return t(`${y}년 ${Number(mo)}월`, `${y}-${mo}`) }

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
          <IconButton on={tab === 'fix'} aria-pressed={tab === 'fix'} data-tip={t('수정 — 고친 글을 보냄', 'Edit — send your edited text')}
            aria-label={t('수정', 'Edit')} onClick={() => onTab(tab === 'fix' ? 'info' : 'fix')}>{Icon.pencil}</IconButton>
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
  const on = useRef<HTMLElement>(null)
  useEffect(() => { on.current?.scrollIntoView({ block: 'nearest' }) }, [picked?.n, picked?.sec])
  if (!rows.length) return <p className="muted">{t('이 쪽을 고친 업데이트가 아직 없습니다', 'No update has changed this page yet')}</p>
  const confirm = async (r: HistoryRow) => {
    const sec = secs[r.sec]!
    const key = checkKey(part, sectionAnchor(sec, r.sec))
    // 이 줄이 그 절의 마지막 남은 줄이면 절 전체를 확인함으로(고쳐 보낸 표시도 지움), 아니면 이 줄만
    const left = prsSince(sec, checkRecord(checks.sections, part, sec, sectionAnchor(sec, r.sec))).filter((n) => n !== r.n)
    setError('')
    try {
      putAboutChecks(await setAboutCheck(left.length ? { key, action: 'ok', pr: r.n } : { key, action: 'check', pr: lastPr(sec) }))
      // 승인한 카드는 「확인한 것」으로 접히므로, 펼쳐 보던 것이면 고른 것(본문 하이라이트)도 푼다
      if (picked?.n === r.n && picked.sec === r.sec) onPick(null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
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
  const card = (r: HistoryRow) => {
    const open = picked?.n === r.n && picked.sec === r.sec
    return (
      <li key={`${r.n}-${r.sec}`}>
        <HistoryCard r={r} section={secs[r.sec]!.title} commit={checks.prCommits[r.n]} open={open} cardRef={open ? on : undefined} enabled={checks.enabled} draft={draft} notes={notesOf(r)}
          onPick={() => pick(r)} onConfirm={() => void confirm(r)} onToggle={(at) => setDraft(draft && fixKey(draft) === fixKey(at) ? null : at)}
          onSend={(at, v) => send(r, at, v)} onClose={() => setDraft(null)} whole={{ n: r.n, sec: r.sec }} />
      </li>
    )
  }
  const left = rows.filter((r) => r.ok === undefined)
  const done = doneUpdates(rows, monthNow())
  // 확인한 업데이트 한 줄. 누르면 그 자리에서 카드(절마다 한 장)로 펼치고, 카드를 접으면 다시 한 줄이 된다
  const line = (u: DoneUpdate) => picked?.n === u.n && u.rows.some((r) => r.sec === picked.sec)
    ? <ol key={u.n} className="about-hist about-hist-unfolded">{u.rows.map(card)}</ol>
    : <button key={u.n} type="button" className={cardClass({ line: true, link: true, className: 'record-line' })} data-ui="고친 업데이트" data-ui-item={`#${u.n}`} data-tip={t('펼치기', 'Expand')} onClick={() => pick(u.rows[0]!)}>
      <span className="kcard-top">
        {u.rows.some((r) => notesOf(r).some((s) => s.mine)) && <CardTurn />}
        <CardLabel>{u.title || t(`업데이트 #${u.n}`, `Update #${u.n}`)}</CardLabel>
        <span className="kcard-m kcard-fixed">{u.rows.length > 1 ? t(`절 ${u.rows.length}개`, `${u.rows.length} sections`) : secs[u.rows[0]!.sec]!.title}</span>
        {shortDate(u.date) && <span className="kcard-m kcard-fixed kcard-when">{shortDate(u.date)}</span>}
      </span>
    </button>
  return (
    <>
      {error && <p className="muted">{error}</p>}
      {left.length > 0 && <ol className="about-hist" data-ui="이력 표">{left.map(card)}</ol>}
      {done.count > 0 && <DoneFold key={part.id} name={t('확인한 것', 'Reviewed')} count={done.count}>
        {() => <>
          {done.recent.map(line)}
          {done.months.map(({ month, list }) => <DoneFold key={month} name={monthName(month)} count={list.length}>{() => list.map(line)}</DoneFold>)}
        </>}
      </DoneFold>}
    </>
  )
}

/** 접은 묶음 한 줄. 기록 목록의 「완료」 접기와 같은 모양이고, 펼칠 때만 안을 그린다 */
function DoneFold({ name, count, children }: { name: string; count: number; children: () => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="record-done-fold about-hist-done" data-ui="확인함" data-ui-item={name} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{name} <span className="n">{count}</span></summary>
      {open && children()}
    </details>
  )
}

/**
 * 이력 카드 하나. 접힌 본문줄의 두세 줄(커밋 본문의 요약)은 카드가 화면 가까이 올 때 그 업데이트만 읽는다(서버가 한 번 읽은 것을 둔다):
 * 쪽을 열 때 모든 업데이트를 읽지 않는다
 */
function HistoryCard({ r, section, commit, open, cardRef, enabled, draft, notes, whole, onPick, onConfirm, onToggle, onSend, onClose }: {
  r: HistoryRow; section: string; commit?: string; open: boolean; cardRef?: React.RefObject<HTMLElement | null>; enabled: boolean; draft: FixAt | null; notes: SentNote[]; whole: FixAt
  onPick(): void; onConfirm(): void; onToggle(at: FixAt): void; onSend(at: FixAt, text: string): Promise<void>; onClose(): void
}) {
  const own = useRef<HTMLElement>(null)
  const ref = cardRef ?? own
  const seen = useSeen(ref)
  const q = useAboutChanges(seen || open ? r.n : undefined)
  const canFix = enabled && r.ok === undefined
  const brief = briefLines(q.data?.summary ?? [], r.title)
  const sent = new Set(notes.flatMap((s) => (s.line ? [s.line] : [])))
  const writing = draft !== null && fixKey(draft) === fixKey(whole)
  const title = r.title || t(`업데이트 #${r.n}`, `Update #${r.n}`)
  return (
    <Card ref={ref} kind="history" link on={open} className="about-hist-card" data-ui="고친 업데이트" data-ui-item={`#${r.n}`} tabIndex={0} aria-expanded={open}
      onClick={onPick} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick() } }}
      top={<>
        {/* 확인 전 카드는 옅은 주황 고리 (11/30 시안 H-2) */}
        {r.todo && <CardTurn pale name={t('확인 전', 'Not reviewed')} />}
        <CardTitle full={open}>{title}</CardTitle>
        {canFix && <CardActions onClick={(e) => e.stopPropagation()}>
          <CardAct icon={Icon.comment} label={t('의견 보내기', 'Send comment')} data-ui="고칠 점" aria-expanded={writing} tip={t('의견 보내기: 카드 아래에 적어 피드백으로', 'Send comment: write it below the card, sent as feedback')} onClick={() => onToggle(whole)} />
          <CardAct icon={Icon.approve} label={t('승인', 'Approve')} data-ui="맞아요" tip={t('승인: 이 업데이트가 맞음 (확인함으로)', 'Approve: this update is right (mark it reviewed)')} onClick={onConfirm} />
        </CardActions>}
      </>}
      bottom={<>
        {shortDate(r.date) && <span className="kcard-when">{shortDate(r.date)}</span>}
        <span>{section}</span>
        {r.ok !== undefined && <span data-ui="확인함">{t(`승인함 ${shortDate(r.ok)}`, `Approved ${shortDate(r.ok)}`)}</span>}
        <CardNum href={href({ page: 'settings', part: 'update', pr: r.n })}
          tip={[t('이 업데이트를 설정 › 업데이트 이력에서 봅니다', 'See this update in Settings › Update history'), commit && t(`커밋 ${commit.slice(0, 7)}`, `Commit ${commit.slice(0, 7)}`)].filter(Boolean).join(' · ')}>{`#${r.n}`}</CardNum>
      </>}>
      {r.ask && <div className="about-hist-ask"><span className="turn-dot" aria-hidden />{r.ask}</div>}
      {open
        ? <div className="about-hist-more"><ChangeSummary data={q.data} n={r.n} title={r.title} fix={canFix ? { draft, sent, toggle: onToggle, send: onSend, sec: r.sec } : undefined} /></div>
        : brief.length > 0 && <ul className="kcard-chg" data-ui="바뀐 것 요약">{brief.map((l, i) => <li key={i} title={l}>{l}</li>)}</ul>}
      <button type="button" className="kcard-more" data-ui="전후 보기" aria-expanded={open} onClick={(e) => { e.stopPropagation(); onPick() }}>{open ? t('접기 ‹', 'Fold ‹') : t('전후 보기 ›', 'Before and after ›')}</button>
      {notes.length > 0 && <SentNotes notes={notes} />}
      {writing && <FixBox label={r.ask ?? t('이 업데이트에 대한 의견', 'Your comment on this update')} onSend={(v) => onSend(whole, v)} onClose={onClose} />}
    </Card>
  )
}

/** 의견을 적는 자리: 카드 전체(line 없음) 또는 바뀐 것 요약의 한 문장 */
interface FixAt { n: number; sec: number; line?: string }
const fixKey = (a: FixAt) => `${a.n}-${a.sec}-${a.line ?? ''}`
interface FixProps { draft: FixAt | null; sent: ReadonlySet<string>; toggle(at: FixAt): void; send(at: FixAt, text: string): Promise<void>; sec: number }

/**
 * 창 대신 그 자리 바로 아래에 펼치는 고칠 점 칸 (11/20 피드백 「문장 단위로 … 바로 아래에 펼쳐지면서」, 시안 about-hist-inline-comment).
 * 상자는 기록 카드의 답 입력란과 같은 작은 입력란 .ac-composer.ac-composer-sm (12/1 가-2b).
 * ⌘↵ 보내기 · Esc 닫기. 카드를 누르면 접히므로 칸 안의 누름은 카드로 올리지 않는다.
 */
function FixBox({ quote, label, onSend, onClose }: { quote?: string; label: string; onSend(v: string): Promise<void>; onClose(): void }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => { if (!v.trim() || busy) return; setBusy(true); try { await onSend(v.trim()) } finally { setBusy(false) } }
  return (
    <div className="ac-composer ac-composer-sm fbp-compose record-reply about-hist-box" data-ui="고칠 점 칸" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {quote && <div className="kcard-quote">{quote}</div>}
      <div className="ac-input"><SendArea rows={2} autoFocus aria-label={label} placeholder={quote ? t('이 문장에 의견', 'Comment on this sentence') : label} value={v} onChange={(e) => setV(e.target.value)} onSend={() => void go()}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }} /></div>
      {/* 카드 안 단추는 채우지 않은 모양 (12/1) */}
      <div className="fbp-compose-row"><span className="sp" /><Button sm data-tip={t('취소 (Esc)', 'Cancel (Esc)')} onClick={onClose}>{t('취소', 'Cancel')}</Button>
        <Button sm data-tip={t('보내기 (⌘↵)', 'Send (⌘↵)')} disabled={!v.trim() || busy} onClick={() => void go()}>{t('보내기', 'Send')}</Button></div>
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
          <Tag>{shown(s.state)}</Tag>
          <TextButton href={href({ page: 'feedback', key: s.key })}>{t('피드백에서 보기 ›', 'See in Feedback ›')}</TextButton>
        </div>
      ))}
    </div>
  )
}

/** 줄 아래에 펼치는 것: 커밋에 적은 바꾼 것 요약. 확인하지 않은 업데이트면 줄마다 💬로 그 문장 바로 아래에 의견을 적는다 */
function ChangeSummary({ data, n, title, fix }: { data?: AboutChanges; n: number; title: string; fix?: FixProps }) {
  const lines = (data?.summary ?? []).filter((l) => !l.endsWith(title) && !title.endsWith(l))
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
                  {fix && <IconButton sm muted className="about-hist-c" data-ui="문장 고칠 점" aria-label={t('이 문장에 의견', 'Comment on this sentence')} data-tip={t('이 문장에 의견', 'Comment on this sentence')}
                    aria-expanded={!!editing} onClick={(e) => { e.stopPropagation(); fix.toggle(at) }}>{Icon.comment}</IconButton>}
                </span>
                {editing && <FixBox quote={l} label={t('이 문장에 의견', 'Comment on this sentence')} onSend={(v) => fix.send(at, v)} onClose={() => fix.toggle(at)} />}
              </li>
            )
          })}</ul>}
        </div>
      ))}
      {data && !data.sentences.length && <p className="muted">{t('이 업데이트는 소개 글의 문장을 바꾸지 않았습니다 (그림 · 표 모양 · 업데이트 번호만)', 'This update did not change sentences of the text (only figures, table shape or update numbers)')}</p>}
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
