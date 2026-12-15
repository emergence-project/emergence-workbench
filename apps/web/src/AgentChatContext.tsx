/**
 * 「이 대화」 › 모델 · 컨텍스트의 컨텍스트 부분 (12/2 사용자 결정, 시안 J 안 a, Claude Code · Claude 데스크톱의 컨텍스트 절처럼):
 * 「57% 사용 · 86k / 150k」 · 컨텍스트 막대(항목마다 색, 12/2 「색은 상태에만」의 예외) · 자동 압축까지 n 남음 · 지금 압축 · (중앙) 새로 시작 ·
 * 압축 n번 · 자동 압축 기준(보기만, 「설정 ›」) · 항목별 목록 · 필요할 때 불러오는 줄 · 펼침 목록(MCP 도구 · Skills · 커스텀 에이전트 · 메모리 파일) · 어림 기준 시각.
 * Codex · Gemini는 쓴 양 / 창과 무채색 막대 하나만 (알려 주는 것이 그것뿐이라).
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { COMPACT_DEFAULTS, compactPctOf } from '@rw/core'
import { agentChatsApi, api, CENTRAL_RID, type Chat, type ChatItem, type ContextEntry } from './api'
import { relativeTime } from './format'
import { go } from './router'
import { t } from './i18n'
import { flash } from './flash'
import { Icon } from './icons'
import { qk } from './queries'
import { FreshStartButton } from './CentralFresh'
import { useFreshMain } from './projectMain'
import { isClaude } from './AgentPick'
import { tokensName } from './agentTokens'
import { barSegments, contextView, partName, pctName, type CtxView } from './chatContext'
import { Button, TextButton } from './parts/Button'

/** 압축 선의 이만큼 차면 곧 압축된다고 알린다 */
const COMPACT_HINT = 0.8
const LIVE = new Set(['running', 'waiting', 'queued'])
const clock = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** 컨텍스트 막대: 칸마다 항목 색(`--ctx-*`), 버퍼는 빗금, 여유는 빈칸. 항목별 몫이 없으면 쓴 양 하나(무채색) */
export function ContextBar({ v }: { v: CtxView }) {
  const segs = barSegments(v)
  const fill = segs.filter((s) => s.key !== 'free' && s.key !== 'buffer')
  const buffer = segs.find((s) => s.key === 'buffer')
  return (
    <div className="ctx-bar" data-ui="컨텍스트 막대" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, v.share) * 100)} aria-label={t('컨텍스트', 'Context')}>
      {fill.map((s) => <i key={s.key} className={`ctx-sw-${s.key}`} style={{ width: `${s.pct}%` }} />)}
      <i className="ctx-gap" />
      {buffer && <i className="ctx-sw-buffer" style={{ width: `${buffer.pct}%` }} />}
    </div>
  )
}

export function ChatContext({ chat }: { chat: Chat }) {
  const client = useQueryClient()
  const claude = isClaude(chat.agent)
  const v = contextView(chat.items)
  const compacts = chat.items.filter((i): i is Extract<ChatItem, { kind: 'compact' }> => i.kind === 'compact')
  const last = compacts.at(-1)
  const central = chat.rid === CENTRAL_RID
  const limits = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, enabled: claude, staleTime: 5 * 60_000 }).data?.limits
  const pct = compactPctOf(limits, central)
  const [sending, setSending] = useState(false)
  const busy = LIVE.has(chat.state) || sending
  const compactNow = () => {
    setSending(true)
    agentChatsApi.send(chat.id, { text: '/compact' }).then((c) => client.setQueryData(qk.agentChat(chat.id), c))
      .catch((e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })).finally(() => setSending(false))
  }
  const left = v?.compactAt !== undefined ? Math.max(0, v.compactAt - v.used) : undefined
  const canCompact = claude && !!v && !chat.archived
  const canFresh = central && !chat.machine && !chat.archived
  const freshMain = useFreshMain(chat, (m) => flash(m, undefined, { error: true })) // 주 대화도 「새로 시작」 (12/15 사용자: 컨텍스트가 차거나 맥락이 이상해지면)
  const b = v?.breakdown
  return <>
    {v ? <>
      <div className="ctx-head" data-ui="컨텍스트" title={v.compactAt ? t(`${tokensName(v.compactAt)}가 되면 앞 내용을 압축합니다 (압축 창 ${tokensName(v.window)})`, `Earlier turns are compacted at ${tokensName(v.compactAt)} (compaction window ${tokensName(v.window)})`) : undefined}>
        <span><b>{Math.round(v.share * 100)}%</b> {t('사용', 'used')}</span><span className="muted">{tokensName(v.used)} / {tokensName(v.window)}</span>
      </div>
      <ContextBar v={v} />
    </> : null}
    {(!v || canCompact || canFresh || freshMain || left !== undefined) && <div className={`ctx-row${v ? '' : ' ctx-empty'}`}>
      <span className="ctx-grow">{!v ? <span className="muted">{t('첫 차례가 끝나면 보입니다', 'Shown after the first turn')}</span> : left !== undefined && t(`자동 압축까지 ${tokensName(left)} 남음`, `${tokensName(left)} left before auto-compact`)}</span>
      {canCompact && <Button sm data-ui="지금 압축" disabled={busy} onClick={compactNow}
        data-tip={busy ? t('차례가 끝난 뒤 압축합니다', 'Compact after the turn ends') : t('앞 내용을 지금 압축합니다 (/compact)', 'Compact earlier turns now (/compact)')}>{t('지금 압축', 'Compact now')}</Button>}
      {canFresh && <FreshStartButton chat={chat} />}
      {freshMain && <Button sm data-ui="주 대화 새로 시작" disabled={busy || !!chat.unopened} onClick={freshMain}
        data-tip={busy ? t('차례가 끝난 뒤 새로 시작합니다', 'Start fresh after the turn') : t('이 주 대화는 보관하고 새 주 대화로 기본 점검부터 다시 합니다', 'Archive this main conversation and begin a new one from the basic check')}>{t('새로 시작', 'Start fresh')}</Button>}
    </div>}
    {(claude || compacts.length > 0) && <span className="ctx-meta" data-ui="요약 횟수" title={t('앞 내용을 압축한 횟수 (자동 · /compact, 대화에 남은 마지막 400줄 안에서)', 'Times earlier turns were compacted (auto or /compact, within the last 400 items)')}>
      {last ? <>{t(`압축 ${compacts.length}번 · 마지막 ${relativeTime(Date.parse(last.at))}`, `Compacted ${compacts.length} time${compacts.length > 1 ? 's' : ''} · last ${relativeTime(Date.parse(last.at))}`)}{` (${tokensName(last.before)}${last.after !== undefined ? ` → ${tokensName(last.after)}` : ''})`}</> : t('아직 압축하지 않았습니다', 'Not compacted yet')}
    </span>}
    {v && v.compactAt && v.used / v.compactAt >= COMPACT_HINT && claude && <span className="muted ac-hint ctx-meta">{t('곧 앞 내용을 자동으로 압축합니다. 나눌 만한 곳이면 지금 압축할 수 있습니다', 'Earlier turns will be compacted soon. At a good break, compact them now')}</span>}
    {claude && v?.compactAt !== undefined && <div className="ctx-row ctx-threshold" data-ui="자동 압축 기준 보기">
      <span className="ctx-grow">{t('자동 압축 기준', 'Auto-compact at')} <b>{pct}% · {tokensName(v.compactAt)}</b> <span className="muted">{central ? t('중앙', 'Central') : t('그 밖의 대화', 'Other conversations')}{pct === COMPACT_DEFAULTS[central ? 'central' : 'other'] ? t(' 기본', ' default') : ''}</span></span>
      <TextButton data-ui="자동 압축 기준 설정으로" onClick={() => go({ page: 'settings', part: 'agents', sub: 'permissions' })}>{t('설정 ›', 'Settings ›')}</TextButton>
    </div>}
    {b && v?.rows && <div data-ui="컨텍스트 항목별">
      <div className="ctx-sub">{t('항목별', 'By category')}</div>
      <div className="ctx-list">
        {v.rows.map((r) => <Row key={r.key + (r.name ?? '')} sw={`ctx-sw-${r.key}`} name={partName(r)} n={r.tokens} p={pctName(r.tokens, v.window)} />)}
        {!!v.deferred?.length && <span className="ctx-gap-row" />}
        {v.deferred?.map((r) => <Row key={`d-${r.key}${r.name ?? ''}`} off name={t(`${partName(r)} · 필요할 때 불러옴`, `${partName(r)} · loaded when needed`)} n={r.tokens} p={t('창 밖', 'outside')} />)}
      </div>
      <div className="ctx-folds">
        <Fold name={t('MCP 도구', 'MCP tools')} list={b.mcp} unit />
        <Fold name="Skills" list={b.skills} />
        <Fold name={t('커스텀 에이전트', 'Custom agents')} list={b.agents} />
        <Fold name={t('메모리 파일', 'Memory files')} list={b.memory} />
      </div>
      <div className="ctx-note">{t(`Claude Code가 어림한 값 · 이번 차례 끝 ${clock(b.at)} 기준`, `Estimated by Claude Code · as of the end of the turn at ${clock(b.at)}`)}</div>
    </div>}
  </>
}

function Row({ sw, name, n, p, off }: { sw?: string; name: string; n: number; p: string; off?: boolean }) {
  return <><span className={sw ? `ctx-sw ${sw}` : undefined} /><span className={off ? 'ctx-off' : undefined}>{name}</span><span className={`ctx-n${off ? ' ctx-off' : ''}`}>{tokensName(n)}</span><span className="ctx-p">{p}</span></>
}

/** 펼침 목록 하나: 이름 · 수, 누르면 줄마다 이름 · (MCP면 도구 수) · 토큰. 없으면 그리지 않는다 */
function Fold({ name, list, unit }: { name: string; list?: ContextEntry[]; unit?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!list?.length) return null
  const count = unit ? list.reduce((s, e) => s + (e.count ?? 0), 0) : list.length
  return <>
    <button className={`ctx-fold${open ? ' open' : ''}`} data-ui="컨텍스트 펼침 목록" aria-expanded={open} onClick={() => setOpen(!open)}>{Icon.caret}{name} <span className="muted">{count}</span></button>
    {open && <ul className="ctx-fold-list">{list.map((e) => <li key={e.name}><span>{e.name}</span><span className="ctx-n">{unit && e.count !== undefined ? t(`${e.count}개`, `${e.count}`) : ''}</span><span className="ctx-n">{tokensName(e.tokens)}</span></li>)}</ul>}
  </>
}
