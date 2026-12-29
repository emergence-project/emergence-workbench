import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { blockKindName, matchBlock, parseNoteBlocks, type BlockMark } from '@rw/core'
import { fileChange, fileHistory, fileVersions, revertFix, type FileChangePlace, type FileCommit, type FileLastChange } from './api'
import { lastChangeText } from './DocInfo'
import { Card, CardAct, CardActions, CardNum, CardTitle } from './parts/Card'
import { useSeen } from './DocCard'
import { AgentTag, UserTag } from './parts/NameTag'
import { paintHistory } from './historyPaint'
import type { RenderOptions } from './ObsidianMarkdown'
import { renderNote } from './noteRender'
import { dropNoteTitle } from './noteNumbers'
import { openRight } from './noteScreen'
import { t } from './i18n'
import { flash } from './flash'
import { store } from './store'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'

/**
 * 노트 버전 기록 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ③′, Overleaf 방식).
 * 기본정보의 「고친 때」를 누르면 열리고 머리줄의 ×로 닫는다(기본 끔. 12/28 사용자 결정, 그 전에는 정보 머리줄의 시계 · ⋯). 켜면 오른쪽 사이드바 「정보」가 이 노트 파일을 고친 커밋 목록이 된다:
 * 커밋마다 이력 카드 하나(12/1 카드 통일 가-2b, 소개 이력과 같은 틀): 상단줄 커밋 제목(끝의 PR 번호는 뺌), 본문줄 바뀐 절 두세 줄과 늘고 준 줄 수,
 * 하단줄 고친 이(작성자와 Co-Authored-By) · 시각 · 커밋 일곱 자. 최근이 위. 지난 일이라 고치기 · 승인은 없고 카드 전체가 고르기다. 하나를 고르면 그 커밋의 git diff를,
 * Shift를 누르고 하나 더 고르면 그 사이 diff 전체를 본문에 겹친다: 더한 글은 밑줄 바탕, 지운 글은 줄 그음.
 * 에이전트가 고친 곳은 진행 색을 옅게, 내가 고친 곳은 회색. 재료는 git 기록뿐이다(#419부터 에이전트 저장은 에이전트 이름으로 커밋).
 */

/** 기본정보 「고친 때」의 값: 누르면 버전 기록이 열린다. 마지막 고침을 모를 때(읽지 못함 · 아직 커밋 없음)도 여는 길은 남긴다 */
export function changedLink(last: FileLastChange | null): ReactNode {
  const text = lastChangeText(last) ?? t('버전 기록 보기', 'View version history')
  return <TextButton inherit className="in-text" data-ui="버전 기록" data-tip={t('버전 기록', 'Version history')} onClick={() => setNoteHistory(true)}>{text}</TextButton>
}

/** 버전 기록 단추: 시계 (소개의 정보 머리줄, AboutHistorySide.tsx) */
export function HistoryButton({ on, onChange }: { on: boolean; onChange(v: boolean): void }) {
  return (
    <IconButton on={on} data-ui="버전 기록" data-tip={on ? t('버전 기록 닫기', 'Close version history') : t('버전 기록', 'Version history')} aria-pressed={on}
      aria-label={t('버전 기록', 'Version history')} onClick={() => onChange(!on)}>{Icon.history}</IconButton>
  )
}

// ---------- 켬 · 고른 커밋 (머리줄 · 사이드바 · 본문이 함께 본다) ----------

interface HistoryState { on: boolean; key: string; picked: string[]; /** ⋯ 메뉴에서 연 블록 하나 (명세 123): key의 노트에서만 */ block?: BlockMark }
const KEY = 'rw-note-history'
/** 켬: 옛 '1'/'0'(수로 읽힘)과 새 참거짓을 다 읽는다 */
export const historyOn = () => store.get(KEY, false, (v) => v === true || v === 1)
const initial = (): HistoryState => ({ on: historyOn(), key: '', picked: [] })
let state = initial()
const listeners = new Set<() => void>()
const set = (next: HistoryState) => { state = next; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useNoteHistory = () => useSyncExternalStore(subscribe, () => state, () => state)

export function setNoteHistory(on: boolean) {
  store.set(KEY, on) // 기억하지 못해도 지금 화면은 바뀐다
  // 먼저 정보 칸으로: 링크 · 인용한 논문 칸은 버전 기록을 끈다 (RightSidebar.tsx)
  if (on) openRight('info')
  set({ on, key: '', picked: [] })
}
/** 고른 커밋: 노트(rid/file)마다. 다른 노트로 가면 풀린다 */
export const pickedFor = (s: HistoryState, key: string) => (s.on && s.key === key ? s.picked : [])
const pick = (key: string, picked: string[]) => set({ on: state.on, key, picked, ...(state.block && state.key === key && { block: state.block }) })
/** 이 노트에서 골라 보는 블록 */
export const blockFor = (s: HistoryState, key: string) => (s.on && s.key === key ? s.block : undefined)
/** 블록의 ⋯ 메뉴 「버전 기록」: 정보 칸을 이 블록을 고친 커밋만으로 연다. 버전 기록을 닫으면 함께 풀린다 */
export function openBlockHistory(rid: string, file: string, block: BlockMark) {
  setNoteHistory(true)
  set({ on: true, key: `${rid}/${file}`, picked: [], block })
}
/** 그 판의 글에서 그 블록이 몇째인지 (읽기 화면의 data-n). 없으면 -1 */
export function blockAt(text: string, mark: BlockMark): number {
  const blocks = parseNoteBlocks(text)
  const b = matchBlock(blocks, mark)
  return b ? blocks.indexOf(b) : -1
}

/** 11/9 21:14 */
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

function Who({ c }: { c: FileCommit }) {
  // 이름 태그 (12/1): 에이전트는 이름의 앞부분으로 알아봐 로고 + 이름(모델 이름은 툴팁), 사용자는 계정 사진 + 「나」
  return <span className="nh-who">{c.authors.map((a) => <span key={a.name} className={`nh-author${a.agent ? ' ag' : ''}`}>{a.agent ? <AgentTag by={a.name} /> : <UserTag />}</span>)}</span>
}

/** 노트의 커밋을 다시 받는다 (되돌린 뒤 · 노트가 바뀐 뒤) */
export const historyKey = (rid: string, file: string) => ['file-history', rid, file]
export const useCommits = (rid: string, file: string, block?: BlockMark) => useQuery({ queryKey: ['file-history', rid, file, ...(block ? [block] : [])], queryFn: () => fileHistory(rid, file, block), staleTime: 30_000 })

/** 커밋 제목 끝의 PR 번호 「(#12)」를 뗀다: 제목은 상단줄에, 번호는 하단줄 번호의 툴팁에 */
export function commitTitle(subject: string): { title: string; pr?: number } {
  const m = /^(.*?)\s*\(#(\d+)\)\s*$/s.exec(subject)
  return m && m[1] ? { title: m[1], pr: Number(m[2]) } : { title: subject }
}

/** 바뀐 곳 한 줄: 절 이름(속성 · 첫 부분) + 한 일 + 바뀐 첫 줄 */
export function placeLine(p: FileChangePlace): { name: string; what: string } {
  const name = p.where === 'meta' ? t('속성', 'Properties') : p.where === 'top' ? t('첫 부분', 'Top') : p.section
  const did = p.kind === 'add' ? t('더함', 'Added') : p.kind === 'del' ? t('지움', 'Removed') : t('고침', 'Changed')
  return { name, what: p.text ? `${did} · ${p.text}` : did }
}

/**
 * 커밋 하나의 이력 카드. 본문줄(바뀐 절 두세 줄 · +n −n)은 카드가 화면 가까이 올 때 그 커밋만 읽는다:
 * 목록을 열 때 커밋 200개를 모두 견주지 않는다. 지난 커밋은 바뀌지 않으니 한 번 읽은 것은 둔다.
 * 에이전트가 작은 실수를 바로 고친 커밋(fix, 명세 136 5)에는 이유와 「되돌리기」가 있다. file = 지금 이 노트의 파일
 */
function CommitCard({ rid, file, c, on, onChoose }: { rid: string; file: string; c: FileCommit; on: boolean; onChoose(add: boolean): void }) {
  const ref = useRef<HTMLElement>(null)
  const seen = useSeen(ref)
  const read = useQuery({ queryKey: ['file-change', rid, c.path, c.hash], queryFn: () => fileChange(rid, c.path, c.hash), enabled: seen && !c.change, staleTime: Infinity }).data
  const change = c.change ?? read
  const { title, pr } = commitTitle(c.subject)
  const client = useQueryClient()
  const [undo, setUndo] = useState<'busy' | 'done' | { fail: string } | null>(null)
  const undone = c.fix?.reverted || undo === 'done'
  const revert = () => {
    setUndo('busy')
    revertFix(rid, file, c.hash).then(() => { setUndo('done'); void client.invalidateQueries({ queryKey: ['file-history', rid, file] }) }, (e: Error) => setUndo({ fail: e.message }))
  }
  const changed: ReactNode = change && (change.places.length > 0 || change.added + change.removed > 0) && <>
    {change.places.length > 0 && <ul className="kcard-chg" data-ui="바뀐 곳 요약">
      {change.places.map((p, i) => { const l = placeLine(p); return <li key={i} title={`${l.name} · ${l.what}`}><b>{l.name}</b>{l.what}</li> })}
      {change.more > 0 && <li>{t(`외 ${change.more}곳`, `and ${change.more} more`)}</li>}
    </ul>}
    <span className="kcard-more" title={t(`더한 줄 ${change.added} · 지운 줄 ${change.removed}`, `${change.added} lines added · ${change.removed} removed`)}>+{change.added} −{change.removed}</span>
  </>
  const body = c.fix ? <>
    {c.fix.reasons.length > 0 && <span className="kcard-more" data-ui="고친 이유">{t('이유', 'Reason')}: {c.fix.reasons.join(' · ')}</span>}
    {changed}
    {typeof undo === 'object' && undo && <p className="error-text">{undo.fail}</p>}
  </> : changed
  return (
    <Card ref={ref} kind="history" link on={on} className="nh-card" role="button" tabIndex={0} aria-pressed={on} data-ui="이력 커밋" data-ui-item={c.short}
      title={t('누르면 이 커밋의 변경사항을 본문에 겹칩니다. Shift를 누르고 하나 더 고르면 그 사이 전체', 'Click to overlay this commit on the text. Shift-click another to see everything between the two')}
      onClick={(e) => onChoose(e.shiftKey)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChoose(e.shiftKey) } }}
      top={<>
        <CardTitle>{title || t('(메시지 없음)', '(no message)')}</CardTitle>
        {c.fix && (undone ? <span className="kcard-m">{t('되돌림', 'Reverted')}</span> : <CardActions onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}><CardAct icon={Icon.revert} label={t('되돌리기', 'Revert')} data-ui="작은 고침 되돌리기" disabled={undo === 'busy'}
          tip={t('되돌리기: 이 문단을 고치기 전 글로', 'Revert: put this paragraph back to the text before the fix')} onClick={revert} /></CardActions>)}
      </>}
      bottom={<>
        {c.authors.map((a) => (a.agent ? <AgentTag key={a.name} by={a.name} /> : <UserTag key={a.name} />))}
        <span className="kcard-when">{when(c.at)}</span>
        <CardNum tip={[t(`커밋 ${c.hash}`, `Commit ${c.hash}`), pr !== undefined && `#${pr}`].filter(Boolean).join(' · ')}>{c.hash.slice(0, 7)}</CardNum>
      </>}>
      {body}
    </Card>
  )
}

/** 오른쪽 사이드바: 커밋 목록 (최근이 위) */
export function NoteHistorySide({ rid, file }: { rid: string; file: string }) {
  const h = useNoteHistory()
  const key = `${rid}/${file}`
  const picked = pickedFor(h, key)
  const block = blockFor(h, key)
  const q = useCommits(rid, file, block)
  const commits = q.data?.commits ?? []
  const choose = (hash: string, add: boolean) => {
    if (picked.includes(hash)) return pick(key, picked.filter((x) => x !== hash))
    pick(key, add && picked.length ? [picked[picked.length - 1]!, hash] : [hash])
  }
  return (
    <div className="nh-side" data-ui="노트 이력">
      <div className="nh-side-head"><span className="muted small">{t('커밋 · 최근이 위', 'Commits · newest first')}</span></div>
      {block && <div className="nh-side-head" data-ui="버전 기록의 블록"><span className="nh-block" title={block.title}>{[blockKindName(block.kind), block.title].filter(Boolean).join(' · ')}</span><span className="sp" /><TextButton sm onClick={() => setNoteHistory(true)}>{t('노트 전체 보기', 'Show whole note')}</TextButton></div>}
      {q.isLoading && <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
      {q.error && <p className="muted">{t('버전 기록을 읽지 못했습니다', 'Could not read the version history')}: {(q.error).message}</p>}
      {q.data && !commits.length && <p className="muted">{block ? t('이 블록을 고친 커밋이 아직 없습니다. 저장한 글은 커밋된 뒤 여기에 보입니다.', 'No commit has changed this block yet. Saved edits show here once they are committed.') : t('이 노트를 고친 커밋이 아직 없습니다. 저장한 고침은 올라간 뒤 여기에 보입니다.', 'No commit has changed this note yet. Saved edits show here once they are committed.')}</p>}
      <div className="nh-list" role="list">
        {commits.map((c) => <CommitCard key={c.hash} rid={rid} file={file} c={c} on={picked.includes(c.hash)} onChoose={(add) => choose(c.hash, add)} />)}
      </div>
      <p className="muted small nh-tip">{t('커밋 하나를 고르면 그 커밋의 변경사항을, Shift를 누르고 하나 더 고르면 두 커밋 사이 전체를 본문에 겹칩니다. 앱을 거치지 않고 파일을 고친 에이전트는 "나"로 보일 수 있습니다.', 'Choose one commit to overlay its changes on the text; Shift-click another to see everything between the two. Agents that changed the file outside the app may show as "Me".')}</p>
    </div>
  )
}

/**
 * 본문 대신: 고른 커밋 뒤의 노트를 그리고, 그 전 노트와 비교해 칠한다.
 * 위 띠에 고른 커밋(날짜 · 고친 이 · 번호)과 앞뒤 커밋으로 옮기는 단추.
 */
/** 이력의 한 판에서 머리말을 뗀 본문. ownTitle을 주면 (개념노트) 첫 줄 제목도 읽기처럼 뺀다: 그 판의 머리말 제목이나 지금 제목과 같을 때 */
export function versionBody(text: string, ownTitle?: string): string {
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '')
  if (ownTitle === undefined) return body
  const head = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? ''
  const fmTitle = /^title:\s*["']?(.*?)["']?\s*$/m.exec(head)?.[1]
  const once = dropNoteTitle(body, fmTitle)
  return once !== body ? once : dropNoteTitle(body, ownTitle)
}

export function NoteHistoryBody({ rid, file, options, asset, head, ownTitle, onRestore }: {
  rid: string; file: string; options: RenderOptions; asset?(name: string): string; head?: React.ReactNode
  /** 개념노트: 본문 첫 줄 "# 제목"은 읽기처럼 빼고 그린다 (그 판의 머리말 제목이나 지금 제목과 같을 때) */
  ownTitle?: string
  /** 있으면 고른 커밋 때의 글로 돌리는 「되돌리기」를 둔다 (작업 노트, 명세 156 Q17). 되돌리지 못하면 던진다 */
  onRestore?(c: FileCommit): Promise<unknown>
}) {
  const h = useNoteHistory()
  const client = useQueryClient()
  const [restoring, setRestoring] = useState(false)
  const key = `${rid}/${file}`
  const picked = pickedFor(h, key)
  const block = blockFor(h, key)
  const commits = useCommits(rid, file, block).data?.commits ?? []
  const idx = picked.map((p) => commits.findIndex((c) => c.hash === p)).filter((i) => i >= 0).sort((a, b) => a - b)
  const newer = commits[idx[0] ?? -1], older = commits[idx[idx.length - 1] ?? -1]
  const v = useQuery({
    queryKey: ['file-versions', rid, file, newer?.hash, older?.hash],
    queryFn: () => fileVersions(rid, file, newer!.hash, older !== newer ? older!.hash : undefined),
    enabled: !!newer, staleTime: Infinity,
  })
  const beforeHtml = useMemo(() => (v.data ? renderNote(versionBody(v.data.before, ownTitle), options, asset) : ''), [v.data, options, asset, ownTitle])
  const afterHtml = useMemo(() => (v.data ? renderNote(versionBody(v.data.after, ownTitle), options, asset) : ''), [v.data, options, asset, ownTitle])
  const beforeRef = useRef<HTMLDivElement>(null)
  const afterRef = useRef<HTMLDivElement>(null)
  // 한 사람만 고친 범위면 그 사람의 색: 에이전트만이면 진행 색 옅게, 나만이면 회색, 섞이면 회색
  const span = idx.length ? commits.slice(idx[0], idx[idx.length - 1]! + 1) : []
  const agentOnly = span.length > 0 && span.every((c) => c.authors.every((a) => a.agent))
  useLayoutEffect(() => {
    if (!beforeRef.current || !afterRef.current || !v.data) return
    afterRef.current.innerHTML = afterHtml
    // 칠하다 실패해도 화면을 비우지 않는다: 칠하지 않은 후 글을 그대로 보인다
    try { paintHistory(beforeRef.current, afterRef.current, `nh-ins ${agentOnly ? 'ag' : 'me'}`, 'nh-del') } catch (e) { console.warn('이력 칠하기', e); afterRef.current.innerHTML = afterHtml }
    // 블록 하나의 버전 기록이면 그 블록이, 아니면 처음 바뀐 곳이 보이게 내린다: 긴 노트의 맨 위에서는 무엇이 바뀌었는지 보이지 않는다
    afterRef.current.querySelector(block ? `.nb[data-n="${blockAt(v.data.after, block)}"]` : '.nh-ins, .nh-del')?.scrollIntoView({ block: 'center' })
  }, [afterHtml, beforeHtml, agentOnly, v.data, block])
  if (!newer) return null
  // 커밋 하나를 고르고 지금 글이 아닐 때만. 블록만 보는 중에는 두지 않는다: 되돌리는 것은 노트 전체다
  const canRestore = !!onRestore && !block && newer === older && (idx[0] ?? 0) > 0
  const restore = async () => {
    if (!onRestore || restoring) return
    setRestoring(true)
    try {
      await onRestore(newer)
      pick(key, [])
      flash(t(`${when(newer.at)}의 글로 되돌렸습니다. 버전 기록에서 다시 되돌릴 수 있습니다`, `Restored the text of ${when(newer.at)}. You can go back from the version history`))
      void client.invalidateQueries({ queryKey: historyKey(rid, file) })
    } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) } finally { setRestoring(false) }
  }
  const step = (d: number) => { const i = (idx[0] ?? 0) + d; const c = commits[i]; if (c) pick(key, [c.hash]) }
  return (
    <div className="scroll md-note-read nh-body" data-ui="이력 본문">
      <div className="nh-bar" data-ui="고른 버전">
        <span className="nh-bar-what">
          <b>{when(newer.at)}</b><Who c={newer} /><span className="muted mono">{older && older !== newer ? `${older.short}^..${newer.short}` : newer.short}</span>
          {older && older !== newer && <span className="muted">{t(`· 커밋 ${idx[idx.length - 1]! - idx[0]! + 1}개`, `· ${idx[idx.length - 1]! - idx[0]! + 1} commits`)}</span>}
        </span>
        <span className="sp" />
        {canRestore && <Button data-ui="이 버전으로 되돌리기" title={t('노트 전체를 이 커밋 때의 글로 되돌립니다', 'Put the whole note back to the text of this commit')} disabled={restoring || !v.data?.found} onClick={() => void restore()}>{t('되돌리기', 'Restore')}</Button>}
        <Button disabled={(idx[idx.length - 1] ?? 0) >= commits.length - 1} onClick={() => step(1)}>{t('← 이전', '← Earlier')}</Button>
        <Button disabled={(idx[0] ?? 0) <= 0} onClick={() => step(-1)}>{t('다음 →', 'Later →')}</Button>
      </div>
      {head}
      <div className="page-body cn-body md-note-body">
        {v.isLoading && <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
        {v.data && !v.data.found && <p className="muted">{t('이 커밋을 찾지 못했습니다', 'Could not find this commit')}</p>}
        <div ref={beforeRef} className="ob-md" hidden dangerouslySetInnerHTML={{ __html: beforeHtml }} />
        <div ref={afterRef} className="ob-md nh-after" />
      </div>
    </div>
  )
}
