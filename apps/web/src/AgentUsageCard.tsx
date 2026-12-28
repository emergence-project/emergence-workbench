// /usage 카드 (11/30 사용자 승인 시안): 앱이 직접 받아 계정마다 5시간 · 주간 사용량, 다시 차는 때, 맡은 대화 종류를 보인다. Codex 대화는 Codex 계정, 그 밖은 Claude 계정 (12/28).
// 읽은 때의 값을 그대로 남긴다. 막대 · 시각 모양은 설정 › 에이전트 › 에이전트 계정과 기기관리와 같다(ClaudeAccountsSettings의 LimitBar · when)
import type { AccountRole, ChatItem } from './api'
import { ACCOUNT_ROLES, LimitBar, ROLE, fiveMissing, fiveMissingText, when } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { href } from './router'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'

type UsageItem = Extract<ChatItem, { kind: 'usage' }>

/** 맡은 대화: 중앙 밖의 종류가 모두 이 계정이면 「기본」 하나로 (12/26 기본 계정 하나, 명세 138) */
export const usageUses = (roles: readonly AccountRole[]): string[] => {
  const rest = ACCOUNT_ROLES.filter((r) => r !== 'central'), all = rest.every((r) => roles.includes(r))
  return [...(all ? [t('기본', 'Default')] : []), ...roles.filter((r) => !all || r === 'central').map((r) => ROLE[r]()[0])]
}

export function UsageCard({ it, title }: { it: UsageItem; title?: string }) {
  const codex = it.agent === 'codex', by = codex ? 'Codex' : 'Claude Code'
  return (
    <li className="ac-usage" data-ui="사용량" title={title}>
      <div className="ac-usage-head"><b>{t('계정별 사용량', 'Usage per account')}{codex && ' · Codex'}</b><span className="muted">{t('에이전트에게 보내지 않음', 'Not sent to the agent')}</span></div>
      {it.rows ? it.rows.map((r, i) => (
        <div key={i} className="ac-usage-row">
          <div className="ac-usage-name">
            <span>{r.plan ? `${r.name} · ${r.plan}` : r.name}{r.here && <Tag>{t('이 대화', 'This conversation')}</Tag>}</span>
            {r.roles.length > 0 && <span className="muted">{usageUses(r.roles).join(' · ')}</span>}
          </div>
          {r.limits && (r.limits.five || r.limits.week) ? (
            <div className="ac-usage-limits">
              {r.limits.five && <Line name={t('5시간', '5 hours')} w={r.limits.five} />}
              {fiveMissing(r.limits, codex ? 'codex' : 'claude') && <div className="ac-usage-line muted" data-ui="알리지 않은 한도">{fiveMissingText()}</div>}
              {r.limits.week && <Line name={t('이번 주', 'This week')} w={r.limits.week} />}
            </div>
          ) : <div className="muted">{t(`아직 모름 — 로그인하지 않았거나 ${by}가 답하지 않았습니다`, `Not known yet — not logged in, or ${by} did not answer`)}</div>}
        </div>
      )) : it.error ? <span className="error-text">! {it.error}</span> : <span className="muted">{t('읽는 중…', 'Reading…')}</span>}
      {it.rows && <TextButton sm className="ac-usage-more" href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('기본 계정 고르기는 설정 › 에이전트 › 대화 기본 설정', 'Pick the default account in Settings › Agents › Conversation defaults')}</TextButton>}
    </li>
  )
}

function Line({ name, w }: { name: string; w: { used: number; resetsAt?: string } }) {
  return (
    <div className="ac-usage-line">
      <LimitBar name={name} w={w} />
      {w.resetsAt && <span className="muted">{t(`${when(w.resetsAt)}에 다시 참`, `Resets ${when(w.resetsAt)}`)}</span>}
    </div>
  )
}
