// 설정 › 에이전트 › 에이전트 계정과 기기관리 (12/1 사용자 결정 「기기별 계정을 모아서 보고 다 같이 관리하는 중앙 통제실」, 같은 날 시안 「에이전트 설정 탭 넷」 1절):
// 기기별 계정 = 표 하나, 줄 하나 = 한 기기에 로그인한 계정 하나 (칸: 계정 | 기기 | 역할 | 관리). 그 전(12/1 첫 판)에는 서버 · 이 맥 · 다른 기기 · Claude · Codex로 나뉜 절 여럿.
// 자료: 서버를 쓰는 맥이면 서버의 목록(place가 붙음) + 이 맥의 목록(here) + 다른 기기(기기 알림, devices.ts), 서버가 없으면 이 컴퓨터 + 다른 기기. 차례는 기기마다(서버 → 이 맥 → 다른 기기).
// 더하기 · 로그인은 이 컴퓨터 줄에서만 (로그인 브라우저가 그 기기에서 열린다). 빼기는 다른 기기 · 서버 줄에서도 (12/2, 그 기기가 다음 알림 때 뺀다).
// 기기 기본 로그인은 그 기기에서만. 역할은 읽기만(고르기는 대화 기본 설정)
// 여러 기기로 쓰기가 꺼진 맥(12/2, 새 설치의 기본)은 「이 맥의 계정」: 기기 칸 대신 한도, 다른 기기의 줄 · 다른 기기에 더하기 없음
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { api as settingsApi, devicesApi, type AccountKind, type ClaudeAccountRow, type ClaudeAccounts, type Device, type DeviceAccount, type Devices } from './api'
import { RemoteLoginButton, RemoteSignRow, accountJob, watchingJobs } from './AgentAccountRemote'
import { AddAccountDialog } from './AgentAccountAdd'
import { useAgentKinds } from './AgentPick'
import { merged, ordered, readAccountOrder, saveAccountOrder } from './accountOrder'
import { AgentLogo } from './agentLogos'
import { AiKeyAccounts } from './AiKeySettings'
import { askConfirm } from './askText'
import { ChatGptConnect } from './ChatGptConnect'
import { ACCOUNT_API, DEFAULT_ACCOUNT, Limits, accountKey, useAgentAccounts, usesOf } from './ClaudeAccountsSettings'
import { SpendBar } from './ConsoleSpend'
import { t, HERE } from './i18n'
import { Icon } from './icons'
import { useMultiDevice } from './multiDevice'
import { moveId } from './projectProfile'
import { qk } from './queries'
import { href } from './router'
import { CopyButton } from './SetupChecklist'
import { putInTerminal, useTerminalAvailable } from './TerminalPane'
import { Tag } from './parts/Tag'

const KINDS: AccountKind[] = ['claude', 'codex']
const LOGO = { claude: 'claude-code', codex: 'codex' } as const
/** 「터미널에서 로그인」이 넣는 명령 (Enter는 사람이) */
const LOGIN_CMD: Record<AccountKind, string> = { claude: 'claude auth login', codex: 'codex login' }
const isAgent = (a: DeviceAccount): a is DeviceAccount & { kind: AccountKind } => a.kind === 'claude' || a.kind === 'codex'

export function AgentAccountsPage({ onSaved }: { onSaved(message: string): void }) {
  return (<>
    <AccountTable onSaved={onSaved} />
    <AiKeyAccounts onSaved={onSaved} />
  </>)
}

function AccountTable({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const claude = useAgentAccounts('claude').data
  const codex = useAgentAccounts('codex').data
  const place = claude?.place ?? codex?.place
  // 서버의 목록을 읽었으면 위는 서버 줄, 이 맥 줄은 here 목록. 서버에 닿지 않으면 위 목록이 곧 이 맥의 것 (place.error)
  const remote = !!place && !place.error
  const hereClaude = useAgentAccounts('claude', remote, true).data
  const hereCodex = useAgentAccounts('codex', remote, true).data
  const here = { claude: remote ? hereClaude : claude, codex: remote ? hereCodex : codex }
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // 여러 기기로 쓰기가 꺼져 있으면 (12/2 혼자 쓰기) 이 맥의 계정만: 기기 칸 대신 한도, 다른 기기의 계정 · 다른 기기에 더하기 없음
  const multi = useMultiDevice()
  const devices = useDevices(multi)
  // 다른 기기에 더하기 (12/2): 서버로 정한 컴퓨터가 있을 때만 (걸어 둘 곳), 켜진 기기만
  const targets = multi && devices?.server ? devices.devices.filter((d) => !d.this && d.online).map((d) => ({ name: d.name, label: `${d.label ?? d.name}${d.server ? t(' · 서버', ' · Server') : ''}` })) : []
  const add = useMutation({
    mutationFn: async ({ kind, name, type, limit, device }: { kind: AccountKind; name: string; type?: 'subscription' | 'console'; limit?: number; device?: string }) => {
      if (!device) return ACCOUNT_API[kind].add(name, type, limit)
      client.setQueryData(qk.devices, await accountJob(device, { op: 'add', kind, name, ...(type && { type }) }))
      void client.invalidateQueries({ queryKey: accountKey(kind, false) })
      onSaved(t('그 기기에 계정 추가를 걸었습니다. 받으면 표의 그 줄에 로그인 주소가 보입니다', 'Asked that device to add the account. Its sign-in link shows in the table once it takes it'))
      return null
    },
    onSuccess: (v) => { setErr(null); setAdding(false); if (v) client.setQueryData(accountKey(v.kind, remote), v) },
    onError: (e: Error) => setErr(e.message),
  })
  // 줄마다 손잡이로 순서를 바꾼다 (12/4 피드백): 끌거나 화살표 키로. 저장한 적이 없으면 서버 → 이 맥 → 다른 기기
  const others = multi ? otherDevices(devices, remote) : []
  const lists = [
    ...(remote ? KINDS.map((k) => ({ k, place: 'server' as const, data: k === 'codex' ? codex : claude })) : []),
    ...KINDS.map((k) => ({ k, place: remote ? 'here' as const : 'only' as const, data: here[k] })),
  ]
  const rows: { id: string; list?: (typeof lists)[number]; account?: string; device?: Device; at?: number }[] = [
    ...lists.flatMap((list) => (list.data?.accounts ?? [undefined]).map((a) => ({ id: `${list.place === 'server' ? 'server' : 'here'}:${list.k}:${a?.id ?? ''}`, list, ...(a && { account: a.id }) }))),
    ...others.flatMap((device) => { const n = device.accounts.filter(isAgent); return (n.length ? n : [undefined]).map((a, at) => ({ id: `${device.name}:${a?.kind ?? ''}:${a?.id ?? `${a?.name ?? ''}#${at}`}`, device, at })) }),
  ]
  const [saved, setSaved] = useState(readAccountOrder)
  const [drag, setDrag] = useState<{ from: string; over: string | null } | null>(null)
  const kept = ordered(rows.map((r) => r.id), saved)
  const order = drag?.over ? moveId(kept, drag.from, drag.over) : kept
  const keep = (ids: string[]) => { const next = merged(ids, saved); setSaved(next); saveAccountOrder(next) }
  const linkAt = order.find((id) => rows.some((r) => r.id === id && r.account))
  const grip = (id: string, name: string) => rows.length < 2 ? undefined : (
    <button className="ag-grip" draggable data-ui="계정 순서" data-tip={t('끌거나 ↑ ↓ 키로 순서 바꾸기', 'Drag, or press ↑ ↓, to reorder')} aria-label={t(`「${name}」 순서 바꾸기 (↑ ↓ 키)`, `Reorder "${name}" (↑ ↓ keys)`)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id)
        const row = e.currentTarget.closest('tr')
        if (row) e.dataTransfer.setDragImage(row, 12, 12)
        setDrag({ from: id, over: null })
      }}
      onDragEnd={() => setDrag(null)}
      onKeyDown={(e) => {
        const to = order[order.indexOf(id) + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)]
        if (!to || to === id) return
        e.preventDefault()
        keep(moveId(order, id, to))
        // 줄이 옮겨지면 브라우저가 초점을 놓을 수 있다: 이어서 누르게 되돌린다
        const el = e.currentTarget
        requestAnimationFrame(() => el.focus())
      }} />
  )
  const cli = { claude: !!here.claude?.cli, codex: !!here.codex?.cli }
  return (<>
    <h3 className="set-h3">{multi ? t('기기별 계정', 'Accounts per device') : t(`${HERE.ko}의 계정`, `Accounts on ${HERE.en}`)}</h3>
    <p className={place?.error ? 'error-text' : 'set-desc'}>{place?.error ?? (multi
      ? t('줄 하나가 한 기기에 로그인한 계정 하나입니다. 대화는 대화가 도는 기기의 계정으로 돌고, 역할은 대화 기본 설정에서 고릅니다.', 'Each row is one account signed in on one device. A conversation runs on an account of the device it runs on; roles are chosen in Conversation defaults.')
      : t(`${HERE.ko}에 로그인한 Claude · Codex 계정입니다. 역할은 대화 기본 설정에서 고릅니다.`, `Claude and Codex accounts signed in on ${HERE.en}. Roles are chosen in Conversation defaults.`))}</p>
    <div className="ag-table-box" data-ui="기기별 계정">
      <table className="ag-table ag-accts" onDragOver={(e) => { if (drag) e.preventDefault() }} onDrop={(e) => { if (!drag) return; e.preventDefault(); if (drag.over) keep(order); setDrag(null) }}>
        <thead><tr><th>{t('계정', 'Account')}</th><th>{multi ? t('기기', 'Device') : t('한도', 'Limit')}</th><th>{t('역할', 'Role')}</th><th className="ag-manage">{t('관리', 'Manage')}</th></tr></thead>
        {order.map((id) => rows.find((r) => r.id === id)).filter((r) => !!r).map((r) => {
          const move: RowMove = { grip: (name) => grip(r.id, name), lifted: drag?.from === r.id, onOver: () => { if (drag && r.id !== drag.from && drag.over !== r.id) setDrag({ ...drag, over: r.id }) } }
          return r.list
            ? <ListRows key={r.id} kind={r.list.k} place={r.list.place} only={r.account} link={r.id === linkAt} solo={!multi} move={move} onSaved={onSaved} />
            : r.device && <OtherDeviceRows key={r.id} d={r.device} at={r.at ?? 0} relay={!!devices?.server} move={move} onSaved={onSaved} />
        })}
        <tfoot><tr><td colSpan={4}>
          {cli.claude || cli.codex || targets.length
            ? <button className="btn" data-ui="계정 추가" onClick={() => setAdding(true)}>{t('＋ 계정 추가', '＋ Add account')}</button>
            : <span className="muted">{t(`${HERE.ko}에 Claude Code · Codex가 없어 계정을 추가하지 못합니다.`, `Claude Code and Codex are not on ${HERE.en}, so accounts cannot be added.`)}</span>}
          {err && <span className="error-text"> {err}</span>}
        </td></tr></tfoot>
      </table>
    </div>
    {adding && <AddAccountDialog cli={cli} busy={add.isPending} targets={targets} onClose={() => setAdding(false)} onAdd={(kind, name, type, limit, device) => add.mutate({ kind, name, type, limit, device })} />}
  </>)
}

/** 줄(계정 하나 = tbody 하나)의 손잡이와 끌기 */
interface RowMove { grip(name: string): ReactNode; lifted: boolean; onOver(): void }

/**
 * 한 목록의 계정 한 줄 (only = 그 계정의 id, 없으면 목록을 읽지 못한 까닭만). place: server = 서버를 쓰는 맥이 읽은 서버의 목록(보기만), here = 그 맥의 이 맥 목록, only = 서버가 없는 맥의 목록(곧 이 맥).
 * link = 역할 칸에 「대화 기본 설정 ›」 링크를 붙일 첫 줄
 */
function ListRows({ kind, place, only, link, solo, move, onSaved }: { kind: AccountKind; place: 'server' | 'here' | 'only'; only?: string; link: boolean; solo?: boolean; move: RowMove; onSaved(m: string): void }) {
  const client = useQueryClient()
  const q = useAgentAccounts(kind, true, place === 'here')
  const [err, setErr] = useState<string | null>(null)
  const run = useMutation({
    mutationFn: (f: () => Promise<ClaudeAccounts>) => f(),
    onSuccess: (v) => { setErr(null); client.setQueryData(accountKey(kind, place === 'here'), v) },
    onError: (e: Error) => setErr(e.message),
  })
  // 서버 줄의 빼기 (12/2): 서버 컴퓨터의 이름은 기기 목록에서
  const serverDevice = useDevices(place === 'server')?.devices.find((d) => d.server)
  const s = q.data
  if (!s) return q.error ? <tbody><tr><td colSpan={4} className="error-text">{q.error.message}</td></tr></tbody> : null
  const device = place === 'server' ? s.place?.server ?? t('서버', 'Server') : t(HERE.ko, HERE.En)
  const fromServer = (a: ClaudeAccountRow) => serverDevice && a.id !== DEFAULT_ACCOUNT ? () => devicesApi.removeAccount(serverDevice.name, kind, a.id).then(() => { void client.invalidateQueries({ queryKey: accountKey(kind, false) }); void client.invalidateQueries({ queryKey: qk.devices }) }) : undefined
  return (
    <tbody data-ui={kind === 'codex' ? 'Codex 계정' : 'Claude 계정'} className={move.lifted ? 'lifted' : undefined} onDragOver={move.onOver}>
      {s.accounts.filter((a) => a.id === only).map((a) => (
        <AccountRow key={a.id} kind={kind} a={a} device={device} solo={solo} server={place === 'server'} mine={place !== 'server'}
          uses={place === 'here' ? [t(`「${HERE.ko}」 대화`, `"${HERE.En}" conversations`)] : usesOf(s, a.id)} link={link} grip={move.grip}
          busy={run.isPending} onRun={(f) => run.mutate(f)} onSaved={onSaved} onError={setErr} {...(place === 'server' && { onRemoteRemove: fromServer(a), ...(serverDevice && { remote: { name: serverDevice.name, done: () => void client.invalidateQueries({ queryKey: accountKey(kind, false) }) } }) })} />
      ))}
      {err && <tr><td colSpan={4} className="error-text">{err}</td></tr>}
    </tbody>
  )
}

/** 계정 칸: 로고 · 이름(굵게) · 요금제 태그, 아래 이메일. 기기 기본 로그인(이 컴퓨터 계정)은 이메일 앞부분을 이름으로 */
function AccountCell({ kind, name, plan, sub, grip }: { kind: AccountKind; name: string; plan?: string; sub?: string; grip(name: string): ReactNode }) {
  return (
    <td>
      <span className="ag-name">{grip(name)}<AgentLogo agent={LOGO[kind]} /><b>{name}</b>{plan && <Tag>{plan}</Tag>}</span>
      {sub && <span className="ag-cell-sub">{sub}</span>}
    </td>
  )
}

function AccountRow({ kind, a, device, solo, server, mine, uses, link, grip, busy, onRun, onSaved, onError, onRemoteRemove, remote }: {
  kind: AccountKind; a: ClaudeAccountRow; device: string
  /** 여러 기기로 쓰기가 꺼짐: 기기 칸 대신 한도만 (12/2) */
  solo?: boolean; server: boolean; mine: boolean; uses: string[]; link: boolean; grip(name: string): ReactNode
  busy: boolean; onRun(f: () => Promise<ClaudeAccounts>): void; onSaved(m: string): void; onError(m: string): void
  /** 서버 줄의 빼기 (서버 컴퓨터가 바로 뺀다) */
  onRemoteRemove?: () => Promise<void>
  /** 서버 줄의 로그인 (12/2): 서버 컴퓨터의 이름과, 건 뒤 목록을 다시 받기 */
  remote?: { name: string; done(): void }
}) {
  const [code, setCode] = useState('')
  const api = ACCOUNT_API[kind]
  const base = a.id === DEFAULT_ACCOUNT
  // 콘솔로 더했는데 구독으로 로그인됨: 콘솔 로그인 화면이 구독 조직으로 이어졌다 (11/30 맥 시험). 다시 로그인해 크레딧이 있는 조직을 고른다
  const mismatch = a.type === 'console' && a.billing === 'subscription'
  const isConsole = a.type === 'console' || a.billing === 'console'
  const remove = async () => {
    if (!await askConfirm({ title: t(`「${a.name}」 계정을 제거할까요?`, `Remove the account "${a.name}"?`), hint: t('이 앱에서 그 계정을 로그아웃하고 로그인 폴더를 지웁니다. 대화와 기록은 그대로이고, 그 계정을 쓰던 대화 종류는 기본 계정으로, 기본 계정이었으면 이 컴퓨터 계정으로 돕니다.', 'Signs that account out of this app and deletes its sign-in folder. Conversations and records stay; kinds of conversations that used it go back to the default account.'), ok: t('삭제', 'Delete') })) return
    onRun(() => api.remove(a.id))
    onSaved(t(`「${a.name}」 계정을 제거했습니다`, `Removed "${a.name}"`))
  }
  const name = base ? a.email?.split('@')[0] ?? t('기본 로그인', 'Default sign-in') : a.name
  const sub = [a.email ?? (a.login ? undefined : server ? t('서버에서 로그인하지 않았습니다', 'Not signed in on the server') : t('로그인하지 않았습니다', 'Not signed in')), base ? t('기기 기본 로그인', 'Default sign-in on the device') : undefined].filter(Boolean).join(' · ')
  const signing = mine && a.signing && !a.signing.error
  return (<>
    <tr data-ui={kind === 'codex' ? 'Codex 계정 줄' : 'Claude 계정 줄'} data-ui-item={name}>
      <AccountCell kind={kind} name={name} plan={a.plan ?? (isConsole ? t('콘솔', 'Console') : undefined)} sub={sub} grip={grip} />
      <td>
        {!solo && <DeviceName name={device} on={a.login && !mismatch} server={server} />}
        {a.login && !mismatch && (a.spend ? <SpendBar s={a.spend} {...(a.type === 'console' && mine && { onLimit: (limit: number | null) => onRun(() => api.setLimit(a.id, limit)) })} /> : <Limits l={a.limits} kind={kind} />)}
      </td>
      <td>
        <span className="ag-cell-sub" data-ui="계정 쓰임">{uses.length ? uses.join(' · ') : t('쓰임 없음', 'Not used')}</span>
        {link && <a className="a ag-cell-link" href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('대화 기본 설정 ›', 'Conversation defaults ›')}</a>}
      </td>
      <td className="ag-manage">
        {!mine ? (onRemoteRemove
          ? <span className="setup-acts">
            {remote && (!a.login || a.signing?.error) && !(a.signing && !a.signing.error) && <RemoteLoginButton device={remote.name} kind={kind} id={a.id} onDone={remote.done} onError={onError} />}
            <RemoveOther name={a.name} device={device} now onRemove={onRemoteRemove} onSaved={onSaved} onError={onError} />
          </span>
          : <span className="muted">{t('그 기기에서', 'On that device')}</span>)
          : base ? <ThisComputerAction kind={kind} onSaved={onSaved} onError={onError} />
          : <span className="setup-acts">
            {(!a.login || mismatch || a.signing?.error) && !signing && <button className="btn" disabled={busy} onClick={() => onRun(() => api.login(a.id))}>{t('로그인', 'Sign in')}</button>}
            <button className="icon-btn" data-tip={t('계정 제거', 'Remove account')} aria-label={t('계정 제거', 'Remove account')} onClick={() => void remove()}>{Icon.trash}</button>
          </span>}
      </td>
    </tr>
    {!mine && remote && a.signing && <tr className="ag-extra"><td colSpan={4}><RemoteSignRow target={remote.name} device={device} kind={kind} id={a.id} signing={a.signing} onDone={remote.done} onSaved={onSaved} onError={onError} /></td></tr>}
    {mine && (signing || mismatch || a.signing?.error || base) && <ExtraRow kind={kind} a={a} base={base} mismatch={mismatch} signing={!!signing} code={code} setCode={setCode} busy={busy} onRun={onRun} onSaved={onSaved} />}
  </>)
}

const DeviceName = ({ name, on, server }: { name: string; on: boolean; server?: boolean }) => (
  <span className="ag-device">
    <span className={`g ${on ? 'solved' : 'stopped'}`} role="img" aria-label={on ? t('로그인됨', 'Signed in') : t('로그인 안 됨', 'Not signed in')} />
    {name}{server && <span className="muted"> · {t('서버', 'Server')}</span>}
  </span>
)

/** 줄 아래 한 줄 (표 안에서 이어지는 흐름): 로그인 중 코드 넣기 · 콘솔 어긋남 · 로그인 오류 · 기기 기본 로그인의 안내(깔기 · ChatGPT로 연결) */
function ExtraRow({ kind, a, base, mismatch, signing, code, setCode, busy, onRun, onSaved }: {
  kind: AccountKind; a: ClaudeAccountRow; base: boolean; mismatch: boolean; signing: boolean; code: string; setCode(v: string): void
  busy: boolean; onRun(f: () => Promise<ClaudeAccounts>): void; onSaved(m: string): void
}) {
  const hint = base ? <BaseHint kind={kind} login={a.login} onSaved={onSaved} /> : null
  if (!signing && !mismatch && !a.signing?.error && !hint) return null
  const api = ACCOUNT_API[kind]
  return (
    <tr className="ag-extra"><td colSpan={4}>
      {hint}
      {mismatch && <span className="error-text acct-mismatch" data-ui="콘솔 로그인 어긋남">{t('콘솔이 아니라 Claude 구독으로 로그인되었습니다. 「로그인」을 다시 누르고, 브라우저에서 크레딧이 있는 콘솔 조직을 고르세요.', 'Signed in with a Claude subscription, not the Console. Press Sign in again and pick the Console organization that has the credits in the browser.')}</span>}
      {signing && <span className="ac-acct-signing">
        {t('브라우저에서 로그인하는 중입니다.', 'Signing in in the browser.')}
        {a.signing?.url && <> <a className="a" href={a.signing.url} target="_blank" rel="noreferrer">{t('브라우저가 열리지 않았으면 여기', 'If no browser opened, here')}</a></>}
        {kind === 'claude' && <span className="ac-acct-code">
          <input className="input" value={code} placeholder={t('브라우저가 보여 준 코드', 'Code shown in the browser')} aria-label={t('로그인 코드', 'Sign-in code')} onChange={(e) => setCode(e.target.value)} />
          <button className="btn" disabled={!code.trim() || busy} onClick={() => { onRun(() => api.code(a.id, code)); setCode('') }}>{t('코드 넣기', 'Enter code')}</button>
        </span>}
      </span>}
      {a.signing?.error && <span className="error-text"> {a.signing.error}</span>}
    </td></tr>
  )
}

/** 이 컴퓨터의 그 에이전트 (깔렸는지 · 로그인했는지). Claude는 claude-code */
const useThisComputer = (kind: AccountKind) => useAgentKinds()?.find((k) => k.id === (kind === 'codex' ? 'codex' : 'claude-code'))

/** 기기 기본 로그인이 비었을 때의 안내: 깔 명령, Codex는 「ChatGPT로 연결」(받기 → 브라우저 로그인, 11/20). 할 것이 없으면 없음 */
function BaseHint({ kind, login, onSaved }: { kind: AccountKind; login: boolean; onSaved(m: string): void }) {
  const client = useQueryClient()
  const k = useThisComputer(kind)
  if (kind === 'codex' && k && (!k.installed || k.login !== true)) return <ChatGptConnect onDone={() => {
    void Promise.all([qk.agentKinds, qk.codexAccounts, qk.codex].map((queryKey) => client.invalidateQueries({ queryKey })))
    onSaved(t('ChatGPT로 연결했습니다. 질문에 Codex가 답하게 하려면 API 키 절에서 고르세요', 'Connected ChatGPT. To have Codex answer questions, pick it in the API keys section'))
  }} />
  if (k && !k.installed && !k.bundled) return <span className="muted">{t(`${HERE.ko}에 claude가 없습니다. 깔고 터미널에서 한 번 열어 로그인하세요: `, `claude is not on ${HERE.en}. Install it and open it once in a terminal to sign in: `)}<code className="setup-cmd">{k.install}</code></span>
  if (!login && kind === 'claude') return <span className="muted">{t('터미널에서 claude를 열고 /login으로 로그인하세요.', 'Open claude in a terminal and sign in with /login.')}</span>
  return null
}

/**
 * 기기 기본 로그인 줄의 단추: 「터미널에서 로그인」(앱 안 터미널에 로그인 명령을 넣기만, Enter는 사람이. 코드 블록의 「터미널에서 실행」과 같은 길 putInTerminal).
 * 터미널을 쓸 수 없는 화면이면 Claude는 안내 글, Codex는 그 전의 「다른 계정으로」. 깔리지 않았으면 깔 명령 복사
 */
function ThisComputerAction({ kind, onSaved, onError }: { kind: AccountKind; onSaved(m: string): void; onError(m: string): void }) {
  const client = useQueryClient()
  const terminal = useTerminalAvailable()
  const [switching, setSwitching] = useState(false)
  const k = useThisComputer(kind)
  if (!k) return null
  // Codex가 없거나 ChatGPT 연결 전이면 줄 아래의 「ChatGPT로 연결」
  if (kind === 'codex' && (!k.installed || k.login !== true)) return null
  if (!k.installed && !k.bundled) return k.install ? <CopyButton text={k.install} onSaved={onSaved} /> : null
  if (terminal) return <button className="btn" data-ui="터미널에서 로그인" title={t('앱 안 터미널에 로그인 명령을 넣습니다. 확인하고 Enter를 누르세요', 'Puts the sign-in command in the app\'s terminal. Check it, then press Enter')} onClick={() => putInTerminal(LOGIN_CMD[kind])}>{t('터미널에서 로그인', 'Sign in in terminal')}</button>
  const other = async () => {
    setSwitching(true)
    try {
      await settingsApi.switchCodex()
      await Promise.all([client.invalidateQueries({ queryKey: qk.agentKinds }), client.invalidateQueries({ queryKey: qk.codexAccounts })])
      onSaved(t('Codex에서 로그아웃했습니다. 열린 브라우저에서 다른 ChatGPT 계정으로 로그인하세요', 'Signed out of Codex. Sign in with another ChatGPT account in the browser that opened'))
    } catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setSwitching(false) }
  }
  return kind === 'codex'
    ? <button className="btn" data-ui="다른 계정으로" disabled={switching} onClick={() => void other()}>{t('다른 계정으로', 'Switch account')}</button>
    : <span className="muted ap-hint">{t('터미널에서 claude auth login', 'Run claude auth login in a terminal')}</span>
}

/**
 * 다른 기기의 줄 (12/1): 기기가 서버에 1분마다 보내는 알림에서 읽은 계정 이름 · 요금제 · 한도. 꺼진 기기는 흐리게. at = 그 기기의 몇 번째 계정 (기기 일의 안내는 첫 줄 위).
 * 앱으로 더한 계정(id를 알린 것)은 빼기 (12/2), 기기 기본 로그인은 「그 기기에서」
 */
function OtherDeviceRows({ d, at, relay, move, onSaved }: { d: Device; at: number; /** 서버가 없으면 걸어 둘 곳이 없어 빼기를 보이지 않는다 */ relay: boolean; move: RowMove; onSaved(m: string): void }) {
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const done = (v?: Devices) => { setErr(null); if (v) client.setQueryData(qk.devices, v) }
  return (
    <tbody data-ui="다른 기기의 계정" className={move.lifted ? 'lifted' : undefined} onDragOver={move.onOver}>
      {[...(at === 0 && (d.jobs || (d.online && d.jobError)) ? [
        <tr key={`${d.name}-jobs`} className="ag-extra" data-ui="다른 기기 계정 일"><td colSpan={4}>
          {d.jobs ? <span className="muted">{t(`${d.label ?? d.name}가 받는 중입니다 (켜져 있으면 1분 안).`, `Waiting for ${d.label ?? d.name} to take it (within a minute when on).`)}</span>
            : <span className="error-text">{t(`${d.label ?? d.name}: `, `${d.label ?? d.name}: `)}{d.jobError}</span>}
        </td></tr>,
      ] : []), ...d.accounts.filter(isAgent).slice(at, at + 1).flatMap((a, i) => [
        <tr key={`${d.name}-${i}`} className={d.online ? undefined : 'off'} data-ui="기기 계정" data-ui-item={d.label ?? d.name}>
          <AccountCell kind={a.kind} name={a.name ?? t('기본 로그인', 'Default sign-in')} plan={a.plan} sub={a.off && !a.signing ? t('로그인하지 않았습니다', 'Not signed in') : undefined} grip={move.grip} />
          <td><DeviceName name={d.label ?? d.name} on={d.online && !a.off} server={d.server} />{!d.online && <span className="ag-cell-sub">{t('꺼짐 · 마지막 값', 'Off · last known')}</span>}<Limits l={a.limits} kind={a.kind} /></td>
          <td><span className="ag-cell-sub">—</span></td>
          <td className="ag-manage">{a.id && relay
            ? (d.removing?.some((r) => r.kind === a.kind && r.id === a.id)
              ? <span className="muted" data-ui="계정 빼는 중">{t('빼는 중 · 그 기기가 다음에 알릴 때', 'Removing · when that device next checks in')}</span>
              : <span className="setup-acts">
                {d.online && (a.off || a.signing?.error) && !(a.signing && !a.signing.error) && <RemoteLoginButton device={d.name} kind={a.kind} id={a.id} onDone={done} onError={setErr} />}
                <RemoveOther name={a.name ?? a.id} device={d.label ?? d.name} online={d.online} onRemove={() => devicesApi.removeAccount(d.name, a.kind, a.id ?? '').then((v) => { client.setQueryData(qk.devices, v) })} onSaved={onSaved} onError={setErr} />
              </span>)
            : <span className="muted">{t('그 기기에서', 'On that device')}</span>}</td>
        </tr>,
        ...(a.id && a.signing ? [<tr key={`${d.name}-${i}-sign`} className="ag-extra"><td colSpan={4}><RemoteSignRow target={d.name} device={d.label ?? d.name} kind={a.kind} id={a.id} signing={a.signing} onDone={done} onSaved={onSaved} onError={setErr} /></td></tr>] : []),
      ])]}
      {err && <tr><td colSpan={4} className="error-text">{err}</td></tr>}
    </tbody>
  )
}

/** 표에 보일 다른 기기. skipServer = 위에 서버 줄이 이미 있음 */
const otherDevices = (data: Devices | undefined, skipServer: boolean) =>
  (data?.devices ?? []).filter((d) => !d.this && !(skipServer && d.server) && (d.accounts.some(isAgent) || d.jobs || (d.online && d.jobError)))

/** 기기 목록 (서버 줄 · 다른 기기 줄이 함께 쓴다) */
function useDevices(on = true) {
  // 다른 기기에 로그인을 건 동안(그 기기가 받는 중 · 로그인 중)은 3초마다 (12/2)
  return useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, enabled: on, refetchInterval: (q) => watchingJobs() || q.state.data?.devices.some((d) => d.jobs || d.accounts.some((a) => a.signing && !a.signing.error)) ? 3000 : 60_000 }).data
}

/**
 * 다른 기기 · 서버의 계정 빼기 단추 (12/2 「다른 기기 계정 빼기」). now = 서버 컴퓨터라 바로 빠짐, 아니면 그 기기가 다음에 서버에 알릴 때(켜져 있으면 1분 안) 빠진다.
 * 확인 창에 무엇이 남는지 적는다 (되돌릴 수 없는 지우기)
 */
function RemoveOther({ name, device, now, online = true, onRemove, onSaved, onError }: { name: string; device: string; now?: boolean; online?: boolean; onRemove(): Promise<void>; onSaved(m: string): void; onError(m: string): void }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    const when = now ? t('바로 뺍니다.', 'It is removed right away.') : online ? t('그 기기가 다음에 서버에 알릴 때(1분 안) 뺍니다.', 'It is removed when that device next checks in with the server (within a minute).') : t('그 기기는 꺼져 있습니다. 다시 켜져 서버에 알릴 때 뺍니다.', 'That device is off. It is removed when it is back on and checks in.')
    if (!await askConfirm({ title: t(`${device}의 「${name}」 계정을 제거할까요?`, `Remove the account "${name}" on ${device}?`), hint: t(`${when} 그 기기에서 그 계정을 로그아웃하고 로그인 폴더를 지웁니다. 대화와 기록은 그대로이고, 그 계정을 쓰던 대화 종류는 그 기기의 기본 계정으로 돕니다. 다시 쓰려면 그 기기에서 계정을 추가합니다.`, `${when} It signs that account out on that device and deletes its sign-in folder. Conversations and records stay; kinds of conversations that used it go back to that device's default account. To use it again, add it on that device.`), ok: t('삭제', 'Delete') })) return
    setBusy(true)
    try { await onRemove(); onSaved(now ? t(`${device}에서 「${name}」 계정을 제거했습니다`, `Removed "${name}" on ${device}`) : t(`${device}의 「${name}」 계정 빼기를 걸었습니다. 그 기기가 다음에 알릴 때 빠집니다`, `Removal of "${name}" on ${device} is queued. It goes when that device next checks in`)) }
    catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return <span className="setup-acts"><button className="icon-btn" data-ui="다른 기기 계정 제거" data-tip={t('계정 제거', 'Remove account')} aria-label={t('계정 제거', 'Remove account')} disabled={busy} onClick={() => void go()}>{Icon.trash}</button></span>
}
