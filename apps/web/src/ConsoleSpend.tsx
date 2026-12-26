// 콘솔 계정(API 사용량 청구)의 이번 달 추정 지출 막대 (11/30 API 키 1단계, 시안 「정한 방향」).
// 개인 콘솔 계정은 쓴 돈을 API로 읽을 수 없어서, 대화마다 SDK가 준 추정 비용을 더한 값(서버 agentSpend.ts)을 사용자가 적은 월 한도와 견준다.
// 설정 › 에이전트 › 계정의 콘솔 계정 줄과, 그 계정으로 도는 대화의 「이 대화」 기본정보에 같은 막대가 보인다. 80%를 넘으면 막대는 주의 색, 레일의 계정 단추에 회색 점(AccountPage.tsx, 12/2 주황은 사용자 차례에만).
// 정확한 값은 콘솔이라 「콘솔에서 보기」를 둔다
import { useState } from 'react'
import type { ClaudeAccountRow } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'

type Spend = NonNullable<ClaudeAccountRow['spend']>
/** 콘솔의 사용량 화면 */
export const CONSOLE_USAGE_URL = 'https://platform.claude.com/usage'
/** 이만큼 넘으면 주의 (막대 색 · 레일 점) */
const HIGH = 80

/** 한도 대비 % (한도를 적지 않았으면 undefined) */
export const spendPct = (s: Spend | undefined): number | undefined => (s?.limit ? (s.usd / s.limit) * 100 : undefined)
/** 콘솔 계정이 적은 한도의 80%를 넘었나 (레일 계정 단추의 회색 점) */
export const spendHigh = (a: ClaudeAccountRow): boolean => (spendPct(a.spend) ?? 0) > HIGH
/** 12.40 · 500: 정수면 소수점 없이 */
export const usd = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

/** 이번 달 추정 $12.40 / $500 막대. onLimit이 있으면 연필로 월 한도를 고친다 (더한 콘솔 계정만) */
export function SpendBar({ s, onLimit }: { s: Spend; /** 저장했으면 true (취소하면 false: 고치던 칸이 남는다) */ onLimit?(limit: number | null): Promise<boolean> }) {
  const [editing, setEditing] = useState(false)
  const [v, setV] = useState('')
  const pct = spendPct(s)
  const n = Number(v)
  const ok = v.trim() === '' || (Number.isFinite(n) && n > 0 && n <= 1_000_000)
  const save = () => { if (ok) void onLimit?.(v.trim() === '' ? null : n).then((done) => { if (done) setEditing(false) }) }
  const name = t('이번 달 추정', 'This month (est.)')
  return (
    <span className="acct-limits acct-spend" data-ui="콘솔 지출">
      <span className="acct-limit">
        <span className="acct-limit-name">{name}</span>
        {pct !== undefined && <span className={`acct-meter${pct > HIGH ? ' high' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={name}><i style={{ width: `${Math.min(100, pct)}%` }} /></span>}
        <span className="acct-limit-num">${usd(s.usd)}{s.limit !== undefined && ` / $${usd(s.limit)}`}</span>
      </span>
      {s.limit === undefined && !editing && <span className="muted">{t('월 한도를 적으면 막대로 보입니다', 'Enter a monthly limit to see a bar')}</span>}
      {onLimit && !editing && <IconButton sm data-ui="월 한도 수정" data-tip={t('월 한도 수정', 'Edit monthly limit')} aria-label={t('월 한도 수정', 'Edit monthly limit')} onClick={() => { setV(s.limit !== undefined ? String(s.limit) : ''); setEditing(true) }}>{Icon.pencil}</IconButton>}
      {editing && <span className="acct-spend-edit">
        <input className="input" autoFocus onFocus={(e) => e.target.select()} inputMode="decimal" value={v} placeholder="500" aria-label={t('월 한도 (달러, 비우면 지움)', 'Monthly limit (USD, empty to clear)')} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) save(); if (e.key === 'Escape') setEditing(false) }} />
        <Button disabled={!ok} onClick={save}>{t('저장', 'Save')}</Button>
        <Button onClick={() => setEditing(false)}>{t('취소', 'Cancel')}</Button>
      </span>}
      <TextButton className="acct-console" data-ui="콘솔에서 보기" href={CONSOLE_USAGE_URL} target="_blank" rel="noreferrer">{t('콘솔에서 보기', 'Open in Console')} {Icon.external}</TextButton>
    </span>
  )
}
