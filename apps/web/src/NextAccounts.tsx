// 설정 › 에이전트 › 계정과 기기관리의 「이어서 할 계정」 (명세 137): 한도에 걸리거나 정한 만큼 쓰면 맡긴 일을 잇는 계정의 차례와 「여기까지 쓰기」.
// 서버가 넣을 수 있는 계정과 넣지 못하는 이유를 준다. 표는 기기별 계정 표(.ag-table)와 같은 부품
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { nextAccountsApi, type ClaudeAccounts, type NextAccountRow, type NextAccountsView } from './api'
import { ACCOUNT_NAME, pickLabel, useAccountBooks } from './AgentAccountRoles'
import { askPassword } from './appPassword'
import { AgentLogo } from './agentLogos'
import { DEFAULT_ACCOUNT, KIND_ACCOUNT, LimitBar } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { Icon } from './icons'
import { moveId } from './projectProfile'
import { qk } from './queries'
import { IconButton } from './parts/Button'
import { Select } from './parts/Select'
import { SetRow } from './parts/SetRow'

const LOGO = { claude: 'claude-code', codex: 'codex' } as const
/** 처음 값 (서버 계약 NEXT_UP_TO와 같다. 화면 번들에 zod를 넣지 않으려고 다시 적는다) */
const UP_TO = 80
const STEPS = [50, 60, 70, 80, 90, 100]
const keyOf = (a: { kind: string; id: string }) => `${a.kind}:${a.id}`
const label = (a: { kind: 'claude' | 'codex'; name: string; plan?: string }) => [ACCOUNT_NAME[a.kind], a.name, a.plan !== a.name && a.plan].filter(Boolean).join(' · ')

export function NextAccounts({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.nextAccounts, queryFn: nextAccountsApi.get })
  const [err, setErr] = useState<string | null>(null)
  const save = async (list: NextAccountRow[]) => {
    setErr(null)
    try {
      if (await askPassword({
        title: t('이어서 할 계정을 바꿀까요?', 'Change the accounts to continue on?'), ok: t('저장', 'Save'), kept: t('이어서 할 계정은 그대로입니다.', 'The accounts are unchanged.'),
        items: list.map((a, i) => ({ label: `${i + 1}. ${label(a)}`, meta: t(`${a.upTo}%까지`, `Up to ${a.upTo}%`) })),
        hint: list.length ? t('한도에 걸린 일을 이 차례의 계정으로 잇습니다.', 'Work that hits a limit continues on these accounts, in this order.') : t('목록을 비웁니다. 한도에 걸리면 같은 계정이 풀릴 때까지 기다립니다.', 'This empties the list. After a limit, work waits until the same account resets.'),
        run: async (password) => { client.setQueryData(qk.nextAccounts, await nextAccountsApi.set(list.map(({ kind, id, upTo }) => ({ kind, id, upTo })), password)) },
      })) onSaved(t('이어서 할 계정을 저장했습니다', 'Saved the accounts to continue on'))
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  const v = q.data
  return (<>
    <h3 className="set-h3">{t('이어서 할 계정', 'Accounts to continue on')}</h3>
    <p className="set-desc">{t('맡긴 작업이 한도에 걸리거나 「여기까지 쓰기」를 넘으면, 중앙 대화가 아래에서 쓸 수 있는 계정으로 옮깁니다. 중앙이 막혔으면 앱이 직접 옮깁니다. 중앙이 옮기지 않으면 한도가 풀릴 때 같은 계정으로 자동으로 이어 갑니다. 직접 연 대화도 한도에 걸려 멈추면 같습니다. 끝까지 맡긴 명세의 새 조각은 앱 수정 대화의 계정으로 열고, 그 계정을 쓸 수 없으면 아래에서 위부터 쓸 수 있는 계정으로 엽니다.', 'When assigned work hits a limit or passes "Use up to", the central conversation moves it to a usable account below. If Central is blocked, the app moves it itself. If Central does not move it, it continues by itself on the same account when the limit resets. The same holds for conversations you opened after a limit stops them. New parts of entrusted specs open on the account of app-fix conversations, or on the first usable account from the top when that one cannot be used.')} {t('지금은 Claude 계정끼리만 옮깁니다. Codex 계정은 격리를 확인한 뒤에 씁니다.', 'For now work moves only between Claude accounts. Codex accounts are used after their sandbox is checked.')}</p>
    <CentralAccount />
    <div className="ag-table-box" data-ui="이어서 할 계정">
      {!v ? <p className="muted setup-row">{q.error?.message ?? t('읽는 중…', 'Reading…')}</p> : <NextTable v={v} save={(list) => void save(list)} />}
      {err && <p className="error-text">{err}</p>}
    </div>
  </>)
}

function NextTable({ v, save }: { v: NextAccountsView; save(list: NextAccountRow[]): void }) {
  const ids = v.list.map(keyOf)
  const move = (a: NextAccountRow, by: number) => { const to = ids[ids.indexOf(keyOf(a)) + by]; if (to) save(moveId(ids, keyOf(a), to).map((id) => v.list.find((x) => keyOf(x) === id)!)) }
  const refused = v.choices.filter((c) => c.why)
  const add = (key: string) => { const c = v.choices.find((x) => keyOf(x) === key); if (c) save([...v.list, { kind: c.kind, id: c.id, name: c.name, upTo: UP_TO }]) }
  return (
    <table className="ag-table ag-next">
      <thead><tr><th>{t('계정', 'Account')}</th><th>{t('쓴 양', 'Used')}</th><th>{t('여기까지 쓰기', 'Use up to')}</th><th className="ag-manage" aria-label={t('차례 · 제거', 'Order and remove')} /></tr></thead>
      <tbody>
        {!v.list.length && <tr><td colSpan={4} className="muted">{t('정한 계정이 없습니다. 한도에 걸리면 같은 계정이 풀릴 때까지 기다립니다.', 'No accounts are set. After a limit, work waits until the same account resets.')}</td></tr>}
        {v.list.map((a, i) => (
          <tr key={keyOf(a)} data-ui="이어서 할 계정 줄">
            <td><span className="ag-name"><AgentLogo agent={LOGO[a.kind]} /> {i + 1}. {label(a)}</span>{a.email && <span className="ag-cell-sub">{a.email}</span>}{a.why && <span className="ag-cell-sub">{t(`지금 쓰지 않음: ${a.why}`, `Not used now: ${a.why}`)}</span>}</td>
            <td>{a.used === undefined ? <span className="muted">{t('아직 모름', 'Not known yet')}</span> : <LimitBar name={t('높은 쪽', 'Higher')} w={{ used: a.used }} />}</td>
            <td><Select className="set-select" data-ui="여기까지 쓰기" aria-label={t(`${label(a)} 여기까지 쓰기`, `${label(a)}: use up to`)} value={a.upTo} onChange={(e) => save(v.list.map((x) => (x === a ? { ...x, upTo: Number(e.target.value) } : x)))}>
              {[...new Set([...STEPS, a.upTo])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{t(`${n}%까지`, `Up to ${n}%`)}</option>)}
            </Select></td>
            <td className="ag-manage"><span className="setup-acts">
              <IconButton disabled={i === 0} title={t('위로', 'Move up')} aria-label={t(`${label(a)} 위로`, `Move ${label(a)} up`)} onClick={() => move(a, -1)}>{Icon.up}</IconButton>
              <IconButton disabled={i === v.list.length - 1} title={t('아래로', 'Move down')} aria-label={t(`${label(a)} 아래로`, `Move ${label(a)} down`)} onClick={() => move(a, 1)}>{Icon.down}</IconButton>
              <IconButton title={t('제거', 'Remove')} aria-label={t(`${label(a)} 제거`, `Remove ${label(a)}`)} onClick={() => save(v.list.filter((x) => x !== a))}>{Icon.x}</IconButton>
            </span></td>
          </tr>
        ))}
      </tbody>
      <tfoot><tr><td colSpan={4}>
        <Select className="set-select" data-ui="이어서 할 계정 추가" aria-label={t('이어서 할 계정 추가', 'Add an account to continue on')} disabled={v.choices.every((c) => c.why)} value="" onChange={(e) => add(e.target.value)}>
          <option value="">{t('계정 추가…', 'Add an account…')}</option>
          {v.choices.map((c) => <option key={keyOf(c)} value={keyOf(c)} disabled={!!c.why}>{label(c)}</option>)}
        </Select>
        {refused.map((c) => <span key={keyOf(c)} className="ag-cell-sub" data-ui="넣지 못하는 계정">{t(`${label(c)}: 넣지 못함. ${c.why}`, `${label(c)}: cannot be added. ${c.why}`)}</span>)}
      </td></tr></tfoot>
    </table>
  )
}

/** 중앙이 쓸 계정에 알릴 것: 쓴 만큼 돈을 낼 수 있거나, 맡긴 작업을 하는 계정과 같다 */
export function centralNote(s: Pick<ClaudeAccounts, 'base' | 'roles' | 'accounts'>): string | undefined {
  const id = s.roles.central ?? s.base, cost = s.accounts.find((a) => a.id === id)?.cost
  if (cost) return t(`돈이 들 수 있습니다: ${cost}. 직접 말하면 이 계정으로 답합니다. 앱은 이 계정의 중앙에 계정 옮기기를 부탁하지 않습니다.`, `This may cost money: ${cost}. Central answers you on this account. The app does not ask Central on this account to move work.`)
  return [s.roles.app, s.roles.feedback].some((x) => (x ?? s.base) === id) ? t('맡긴 작업을 하는 계정과 같습니다. 그 계정이 한도에 걸리면 중앙도 멈춰 다른 계정으로 옮기지 못합니다.', 'This is also the account that does the assigned work. When it hits its limit, Central stops too and cannot move the work.') : undefined
}

/** 기기 기본 로그인이 없으면 중앙 · 피드백 처리가 지금 어느 계정을 쓰는지: 추가한 계정의 쓸 곳은 앱이 정하지 않는다 */
export function usesNote(s: Pick<ClaudeAccounts, 'base' | 'roles' | 'accounts'>): string | undefined {
  const own = s.accounts.find((a) => a.id === DEFAULT_ACCOUNT)
  if (!own || own.login || s.accounts.length < 2) return undefined
  const name = (id = s.base) => s.accounts.find((a) => a.id === id)?.name ?? id, central = name(s.roles.central), feedback = name(s.roles.feedback)
  return t(`「${own.name}」에 로그인이 없습니다. 지금 중앙은 「${central}」, 피드백 처리는 「${feedback}」 계정을 씁니다.`, `"${own.name}" is not signed in. Central now uses the account "${central}", and feedback uses "${feedback}".`)
}

/** 중앙이 쓸 계정 (12/25 사용자): 기본 계정과 다르게 고를 수 있는 유일한 자리다. 돈이 들 수 있는 계정도 사용자는 고를 수 있다 */
function CentralAccount() {
  const { books, err, pick } = useAccountBooks(), s = books.claude
  if (!s) return null
  const on = s.unset?.includes('central') ? KIND_ACCOUNT : s.roles.central ?? s.base, name = t('중앙이 쓸 계정', 'Account for Central'), note = err ?? ([usesNote(s), centralNote(s)].filter(Boolean).join(' ') || undefined)
  return <div className="set-rows"><SetRow ui="중앙이 쓸 계정" name={name} {...(note && { note: <span className={err ? 'error-text' : 'ag-cell-sub'}>{note}</span> })}>
    <Select className="set-select" aria-label={name} value={on} onChange={(e) => pick('claude', 'central', e.target.value)}>
      <option value={KIND_ACCOUNT}>{t('기본을 따름', 'Default')}</option>
      {s.accounts.map((a) => <option key={a.id} value={a.id}>{pickLabel(a)}</option>)}
    </Select>
  </SetRow></div>
}
