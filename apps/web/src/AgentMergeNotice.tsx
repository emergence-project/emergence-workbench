// 하나로 합친 설정의 안내 (명세 138 「옛 설정을 옮긴다」: 쓰지 않게 된 값이 있으면 한 번 알린다). 대화 기본 설정의 「계정 · 모델 · 노력」 위에 보인다.
// 계정(12/26 사용자 결정): 기본 계정이 돈이 들 수 있으면 앱은 옮기지 않고, 사용자가 고를 때까지 종류마다 전에 고른 계정을 그대로 쓴다 (서버 claudeAccounts.ts settleKinds).
// 누르면 사라진다: 계정은 기본 계정을 고른 것으로, 나머지는 이 컴퓨터가 안내를 본 것으로 적는다 (mergeSeen)
import { droppedPicks } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { ACCOUNT_KINDS, ACCOUNT_NAME } from './AgentAccountRoles'
import { familyName, useModels } from './AgentPick'
import { CLAUDE_START_MODEL, type AccountKind, type ClaudeAccounts } from './api'
import { accountLabel, ACCOUNT_ROLES, ROLE } from './ClaudeAccountsSettings'
import { effortName } from './effortName'
import { t } from './i18n'
import { Button } from './parts/Button'
import { SetRow } from './parts/SetRow'

/** 계정 장부 하나의 안내. 알릴 것이 없으면 없음 */
export function accountNotice(kind: AccountKind, s: Pick<ClaudeAccounts, 'accounts' | 'base' | 'old'>): { name: string; desc: string } | undefined {
  const old = s.old
  if (!old) return undefined
  const at = (id: string) => s.accounts.find((a) => a.id === id)
  const label = (id: string) => { const a = at(id); return a ? accountLabel(a) : id }
  const was = ACCOUNT_ROLES.flatMap((r) => { const id = old.roles[r]; return id ? [`${ROLE[r]()[0]} 「${label(id)}」`] : [] })
  const wasEn = ACCOUNT_ROLES.flatMap((r) => { const id = old.roles[r]; return id ? [`${ROLE[r]()[0]} "${label(id)}"`] : [] })
  const base = label(s.base), cost = at(s.base)?.cost
  return old.held
    ? { name: t(`${ACCOUNT_NAME[kind]} 계정을 바꾸지 않았습니다`, `${ACCOUNT_NAME[kind]} accounts were not changed`),
        desc: t(`이제 계정은 기본 하나입니다. 기본 계정 「${base}」에 돈이 들 수 있어${cost ? `(${cost})` : ''} 전에 고른 계정을 그대로 씁니다: ${was.join(' · ')}. 아래에서 기본 계정을 고르면 모든 대화가 그 계정을 씁니다.`,
          `There is now one default account. The default "${base}" may cost money${cost ? ` (${cost})` : ''}, so the accounts chosen before are still used: ${wasEn.join(', ')}. Pick a default account below and every conversation uses it.`) }
    : { name: t(`${ACCOUNT_NAME[kind]} 계정을 기본 하나로 합쳤습니다`, `${ACCOUNT_NAME[kind]} accounts are now one default`),
        desc: t(`모든 대화가 기본 계정 「${base}」을 씁니다. 전에 고른 계정: ${was.join(' · ')}.`, `Every conversation uses the default account "${base}". Chosen before: ${wasEn.join(', ')}.`) }
}

/** 모델 · 노력 · 격리가 없는 대화의 권한 · 자동 허용의 안내 글. 알릴 것이 없거나 보았으면 빈 목록 */
export function settingsNotice(s: Pick<AgentSettings, 'kinds' | 'per' | 'mergeSeen'>, model: (id: string) => string): string[] {
  if (s.mergeSeen) return []
  const d = droppedPicks(s, CLAUDE_START_MODEL)
  const was = d.kinds.map((k) => `${ROLE[k.kind]()[0]} ${model(k.model)} · ${effortName(k.effort)}`)
  return [
    ...(was.length ? [t(`새 대화는 모두 아래의 모델과 노력으로 시작합니다. 전에 고른 값: ${was.join(', ')}.`, `Every new conversation starts at the model and effort below. Chosen before: ${was.join(', ')}.`)] : []),
    ...(d.cap ? [t('Codex와 Gemini의 상한이 달라 더 좁은 쪽을 함께 씁니다. 권한과 자동화 범위의 「격리가 없는 대화의 권한」에서 바꿉니다.', 'Codex and Gemini had different limits, so both use the narrower one. Change it in Permissions and automation, "Permission without isolation".')] : []),
    ...(d.auto ? [t('권한보다 넓게 고쳐 둔 자동 허용은 이제 쓰지 않습니다. 그 일은 다시 묻습니다.', 'Allow without asking that was set wider than the permission no longer applies. Those actions ask again.')] : []),
  ]
}

export function AgentMergeNotice({ s, save, locked, books, pick }: { s: AgentSettings; save(p: AgentSettingsBody): void; locked: boolean; books: Partial<Record<AccountKind, ClaudeAccounts>>; pick(kind: AccountKind, role: 'base', id: string): void }) {
  const models = useModels('claude-code')
  const accounts = ACCOUNT_KINDS.flatMap((k) => { const b = books[k], n = b && accountNotice(k, b); return n ? [{ k, base: b.base, held: !!b.old?.held, ...n }] : [] })
  const rest = settingsNotice(s, (id) => familyName(id, models))
  if (!accounts.length && !rest.length) return null
  return (
    <div className="set-rows ag-band" data-ui="합친 설정 안내">
      {accounts.map((a) => (
        <SetRow key={a.k} ui="합친 계정 안내" item={ACCOUNT_NAME[a.k]} name={a.name} desc={a.desc}>
          {/* 돈이 들 수 있는 계정으로 모으는 것은 사용자가 이 단추나 아래의 고르기로만 한다 */}
          <Button data-ui="기본 계정으로 모으기" disabled={!!books[a.k]?.place?.error} onClick={() => pick(a.k, 'base', a.base)}>{a.held ? t('모두 기본 계정으로', 'Use the default for all') : t('확인', 'OK')}</Button>
        </SetRow>
      ))}
      {rest.length > 0 && <SetRow ui="합친 값 안내" name={t('기본값을 하나로 합쳤습니다', 'Defaults are now one set')} desc={rest.join(' ')}>
        <Button data-ui="합친 값 확인" disabled={locked} onClick={() => save({ mergeSeen: true })}>{t('확인', 'OK')}</Button>
      </SetRow>}
    </div>
  )
}
