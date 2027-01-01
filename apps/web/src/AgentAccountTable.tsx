// 설정 › 에이전트 › 에이전트 계정 (12/1 사용자 결정 「기기별 계정을 모아서 보고 다 같이 관리하는 중앙 통제실」, 같은 날 시안 「에이전트 설정 탭 넷」 1절):
// 기기별 계정 = 표 하나, 줄 하나 = 한 기기에 로그인한 계정 하나. 그 전(12/1 첫 판)에는 서버 · 이 맥 · 다른 기기 · Claude · Codex로 나뉜 절 여럿.
// 12/8 (시안 「기기별 계정」 안 라): 제목 줄의 기기 고르기로 한 기기의 계정만 보인다. 칸: 계정 | 한도 | 역할(지금 대화가 도는 기기만) | 관리. 한도는 높은 쪽 막대 하나, 계정 추가는 고른 기기에
// 자료: 서버를 쓰는 맥이면 서버의 목록(place가 붙음) + 이 맥의 목록(here) + 다른 기기(기기 알림, devices.ts), 서버가 없으면 이 컴퓨터 + 다른 기기. 차례는 기기마다(서버 → 이 맥 → 다른 기기).
// 더하기 · 로그인은 이 컴퓨터 줄에서만 (로그인 브라우저가 그 기기에서 열린다). 빼기는 다른 기기 · 서버 줄에서도 (12/2, 그 기기가 다음 알림 때 뺀다).
// 기기 기본 로그인은 그 기기에서만. 역할은 읽기만(고르기는 대화 기본 설정)
// 여러 기기로 쓰기가 꺼진 맥(12/2, 새 설치의 기본)은 「이 맥의 계정」: 기기 고르기 · 다른 기기의 줄 · 다른 기기에 더하기 없음
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { api as settingsApi, devicesApi, type AccountKind, type ClaudeAccountRow, type ClaudeAccounts, type Device, type DeviceAccount, type Devices } from './api'
import { RemoteLoginButton, RemoteSignRow, accountJob, watchingJobs } from './AgentAccountRemote'
import { AddAccountDialog, type AddTarget } from './AgentAccountAdd'
import { useAgentKinds } from './AgentPick'
import { merged, ordered, readAccountOrder, saveAccountOrder } from './accountOrder'
import { AgentLogo } from './agentLogos'
import { askText } from './askText'
import { passwordApi } from './api/appPassword'
import { AppPasswordRow, askPassword, passwordReady, type AskPassword } from './appPassword'
import { AiKeyAccounts } from './AiKeySettings'
import { AcpAgents } from './AcpAgents'
import { ChatGptConnect } from './ChatGptConnect'
import { ACCOUNT_API, DEFAULT_ACCOUNT, Limits, accountKey, useAgentAccounts, usesOf } from './ClaudeAccountsSettings'
import { SpendBar } from './ConsoleSpend'
import { t, HERE } from './i18n'
import { Icon } from './icons'
import { useMultiDevice } from './multiDevice'
import { moveId } from './projectProfile'
import { qk } from './queries'
import { href } from './router'
import { CopyCommandButton } from './CopyCommandButton'
import { putInTerminal, useTerminalAvailable } from './TerminalPane'
import { GoogleRow } from './GoogleConnect'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { PopButton } from './parts/PopButton'

const KINDS: AccountKind[] = ['claude', 'codex']
const LOGO = { claude: 'claude-code', codex: 'codex' } as const
/** 「터미널에서 로그인」이 넣는 명령 (Enter는 사람이) */
const LOGIN_CMD: Record<AccountKind, string> = { claude: 'claude auth login', codex: 'codex login' }
/** 계정 이름의 길이 (서버 계약 RenameAccountBody · AddAccountBody와 같은 값) */
const NAME_MAX = 30
const isAgent = (a: DeviceAccount): a is DeviceAccount & { kind: AccountKind } => a.kind === 'claude' || a.kind === 'codex'

export function AgentAccountsPage({ onSaved }: { onSaved(message: string): void }) {
  return (<>
    <AppPasswordRow />
    <AccountTable onSaved={onSaved} />
    <AiKeyAccounts onSaved={onSaved} />
  </>)
}

/** 기기 고르기의 한 칸 (12/8 시안 「기기별 계정」 안 라): key = 'server' · 'here' · 다른 기기의 이름 */
interface Place { key: string; label: string; on: boolean; server?: boolean; sub: string; peak?: number; add: { here?: true; at?: AddTarget; off?: string } }

/** 그 기기 계정들의 가장 높은 한도 % (5시간 · 이번 주 가운데) */
const peakOf = (ls: ({ five?: { used: number }; week?: { used: number } } | undefined)[]) => {
  const v = ls.flatMap((l) => [l?.five?.used, l?.week?.used]).filter((n): n is number => typeof n === 'number')
  return v.length ? Math.round(Math.max(...v)) : undefined
}

/** 기기 고르기의 켜짐 · 꺼짐 점 */
function Dot({ p }: { p: { on: boolean } }) {
  return <span className={`g ${p.on ? 'solved' : 'stopped'}`} role="img" aria-label={p.on ? t('켜짐', 'On') : t('꺼짐', 'Off')} />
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
  // 여러 기기로 쓰기가 꺼져 있으면 (12/2 혼자 쓰기) 이 맥의 계정만: 기기 고르기 · 다른 기기의 계정 · 다른 기기에 더하기 없음
  const multi = useMultiDevice()
  const devices = useDevices(multi)
  const add = useMutation({
    mutationFn: (sent: Promise<ClaudeAccounts | null>) => sent,
    onSuccess: (v) => { setErr(null); setAdding(false); if (v) client.setQueryData(accountKey(v.kind, remote), v) },
  })
  // 비밀번호는 여기서 보내고 끝낸다: mutation에는 답만 맡긴다 (react-query는 받은 값을 한동안 갖고 있는다)
  const sendAdd = async (kind: AccountKind, name: string, type: 'subscription' | 'console' | undefined, limit: number | undefined, device: string | undefined, password: string) => {
    if (!device) return ACCOUNT_API[kind].add(password, name, type, limit)
    client.setQueryData(qk.devices, await accountJob(device, { op: 'add', kind, name, ...(type && { type }) }, password))
    void client.invalidateQueries({ queryKey: accountKey(kind, false) })
    onSaved(t('그 기기에 계정 추가를 걸었습니다. 받으면 표의 그 줄에 로그인 주소가 보입니다', 'Asked that device to add the account. Its sign-in link shows in the table once it takes it'))
    return null
  }
  // 앱 비밀번호가 없으면 정하는 창이 먼저 뜬다 (명세 140)
  const openAdd = () => { setErr(null); passwordReady().then((ok) => { if (ok) setAdding(true) }, (e: Error) => setErr(e.message)) }
  const cli = { claude: !!here.claude?.cli, codex: !!here.codex?.cli }
  // 기기 고르기 (12/8 사용자 결정, 시안 안 라): 표는 고른 기기 하나의 계정만. 차례는 서버 → 이 맥 → 다른 기기, 처음은 맨 앞(지금 대화가 도는 곳)
  const roleKey = remote ? 'server' : 'here'
  const relay = !!devices?.server
  const where = (key: string, on: boolean) => key === roleKey ? t('지금 대화가 도는 곳', 'Where conversations run now')
    : on ? t('역할은 서버에서 고릅니다. 여기 계정은 이 기기에서 도는 대화에 씁니다.', 'Roles are chosen on the server. Accounts here are for conversations that run on this device.')
    : t('꺼짐 · 마지막 값', 'Off · last known')
  const addTo = (d: Device | undefined, label: string): Place['add'] => !d ? { off: t('기기 목록을 아직 읽지 못했습니다.', 'The device list is not read yet.') }
    : !relay ? { off: t('서버로 정한 컴퓨터가 없어 그 기기에서 더합니다.', 'No computer is set as the server, so add it on that device.') }
    : !d.online ? { off: t('꺼져 있어 더할 수 없습니다. 켜진 뒤 더하세요.', 'It is off, so accounts cannot be added. Add them once it is on.') }
    : { at: { name: d.name, label } }
  const serverDevice = devices?.devices.find((d) => d.server && !d.this)
  const others = multi ? (devices?.devices ?? []).filter((d) => !d.this && !(remote && d.server) && (d.online || d.accounts.some(isAgent) || d.jobs)) : []
  const places: Place[] = [
    ...(remote ? [((label: string): Place => ({ key: 'server', label, on: true, server: true, sub: where('server', true), peak: peakOf([...(claude?.accounts ?? []), ...(codex?.accounts ?? [])].map((a) => a.limits)), add: addTo(serverDevice, label) }))(serverDevice?.label ?? place?.server ?? t('서버', 'Server'))] : []),
    { key: 'here', label: t(HERE.ko, HERE.En), on: true, server: !remote && !!devices?.devices.find((d) => d.this)?.server, sub: where('here', true), peak: peakOf([...(here.claude?.accounts ?? []), ...(here.codex?.accounts ?? [])].map((a) => a.limits)), add: { here: true } },
    ...others.map((d): Place => ({ key: d.name, label: d.label ?? d.name, on: d.online, server: d.server, sub: where(d.name, d.online), peak: peakOf(d.accounts.filter(isAgent).map((a) => a.limits)), add: addTo(d, `${d.label ?? d.name}${d.server ? t(' · 서버', ' · Server') : ''}`) })),
  ]
  const [pickedKey, setPicked] = useState<string | null>(null)
  const picked = places.find((p) => p.key === pickedKey) ?? places[0]!
  // 고른 기기의 줄만 (여러 기기로 쓰기가 꺼져 있으면 모두)
  const show = (key: string) => !multi || key === picked.key
  const roles = !multi || picked.key === roleKey
  const cols = roles ? 4 : 3
  // 줄마다 손잡이로 순서를 바꾼다 (12/4 피드백): 끌거나 화살표 키로. 저장한 적이 없으면 서버 → 이 맥 → 다른 기기. 순서는 기기를 가로질러 하나로 저장하고, 옮기기는 보이는 줄 사이에서
  const lists = [
    ...(remote ? KINDS.map((k) => ({ k, place: 'server' as const, data: k === 'codex' ? codex : claude })) : []),
    ...KINDS.map((k) => ({ k, place: remote ? 'here' as const : 'only' as const, data: here[k] })),
  ]
  const rows: { id: string; dev: string; list?: (typeof lists)[number]; account?: string; device?: Device; at?: number }[] = [
    ...lists.flatMap((list) => (list.data?.accounts ?? [undefined]).map((a) => ({ id: `${list.place === 'server' ? 'server' : 'here'}:${list.k}:${a?.id ?? ''}`, dev: list.place === 'server' ? 'server' : 'here', list, ...(a && { account: a.id }) }))),
    ...others.flatMap((device) => { const n = device.accounts.filter(isAgent); return (n.length ? n : [undefined]).map((a, at) => ({ id: `${device.name}:${a?.kind ?? ''}:${a?.id ?? `${a?.name ?? ''}#${at}`}`, dev: device.name, device, at })) }),
  ]
  const [saved, setSaved] = useState(readAccountOrder)
  const [drag, setDrag] = useState<{ from: string; over: string | null } | null>(null)
  const kept = ordered(rows.map((r) => r.id), saved)
  const order = drag?.over ? moveId(kept, drag.from, drag.over) : kept
  const keep = (ids: string[]) => { const next = merged(ids, saved); setSaved(next); saveAccountOrder(next) }
  const visible = order.flatMap((id) => { const r = rows.find((x) => x.id === id); return r && show(r.dev) ? [r] : [] })
  const linkAt = visible.find((r) => r.account)?.id
  const grip = (id: string, name: string) => visible.length < 2 ? undefined : (
    <button className="ag-grip" draggable data-ui="계정 순서" data-tip={t('끌거나 ↑ ↓ 키로 순서 바꾸기', 'Drag, or press ↑ ↓, to reorder')} aria-label={t(`「${name}」 순서 바꾸기 (↑ ↓ 키)`, `Reorder "${name}" (↑ ↓ keys)`)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id)
        const row = e.currentTarget.closest('tr')
        if (row) e.dataTransfer.setDragImage(row, 12, 12)
        setDrag({ from: id, over: null })
      }}
      onDragEnd={() => setDrag(null)}
      onKeyDown={(e) => {
        const ids = visible.map((r) => r.id)
        const to = ids[ids.indexOf(id) + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)]
        if (!to || to === id) return
        e.preventDefault()
        keep(moveId(order, id, to))
        // 줄이 옮겨지면 브라우저가 초점을 놓을 수 있다: 이어서 누르게 되돌린다
        const el = e.currentTarget
        requestAnimationFrame(() => el.focus())
      }} />
  )
  const a = picked.add
  // 계정 표와 에이전트 표가 같은 기기를 본다. 에이전트 목록은 이 컴퓨터와 서버의 것만 읽을 수 있다
  const mine = !multi || picked.key === 'here', name = mine ? HERE.ko : picked.label, nameEn = mine ? HERE.en : picked.label
  const agentsAt = mine ? 'here' as const : picked.key === 'server' ? 'server' as const : 'other' as const
  return (<>
    <div className="ag-head">
      <h3 className="set-h3">{multi ? t('기기', 'Device') : t(`${HERE.ko}의 계정`, `Accounts on ${HERE.en}`)}</h3>
      {/* 기기 고르기: 눌러 펼치는 메뉴 (12/8 사용자 「눌렀을 때 펼치는 칸으로」). 기기 이름이 길어 한 줄 단추는 넘쳤다 */}
      {multi && places.length > 1 && <PopButton ui="계정 기기 고르기" tip={t('기기 고르기', 'Pick a device')} down pill wide label={<span className="ag-pick-now"><Dot p={picked} /><span className="ag-pick-name">{picked.label}</span> ▾</span>}>
        {(close) => places.map((p) => (
          <button key={p.key} type="button" role="menuitemradio" aria-checked={p.key === picked.key} className={`ac-pop-item ag-pick-item${p.key === picked.key ? ' on' : ''}`} data-ui-item={p.label} onClick={() => { close(); setPicked(p.key) }}>
            <span className="ac-pop-check" aria-hidden>{p.key === picked.key ? Icon.check : null}</span>
            <Dot p={p} />
            <span className="ag-pick-name">{p.label}</span>
            {p.peak !== undefined && <span className={`n${p.peak > 80 ? ' high' : ''}`} title={t('계정들의 가장 높은 한도', 'Highest limit among its accounts')}>{p.peak}%</span>}
          </button>
        ))}
      </PopButton>}
    </div>
    {place?.error ? <p className="error-text">{place.error}</p> : multi && <p className="set-desc">{t('고른 기기의 계정과 에이전트가 아래에 보입니다. 설치와 로그인은 기기마다 따로 합니다.', 'The accounts and agents of the picked device show below. Each device installs and signs in on its own.')}</p>}
    {multi && <p className="ag-dev-line" data-ui="고른 기기">
      <DeviceName name={picked.label} on={picked.on} server={picked.server} bold />
      <span className="ag-cell-sub">{picked.sub}</span>
    </p>}
    {multi && <h3 className="set-h3">{t(`${name}의 계정`, `Accounts on ${nameEn}`)}</h3>}
    <p className="set-desc">{t(`${name}에 로그인한 계정입니다. 에이전트는 이 계정의 구독과 한도로 일합니다.`, `Accounts signed in on ${nameEn}. Agents work on the subscription and limits of these accounts.`)}</p>
    <div className="ag-table-box" data-ui="기기별 계정">
      <table className="ag-table ag-accts" onDragOver={(e) => { if (drag) e.preventDefault() }} onDrop={(e) => { if (!drag) return; e.preventDefault(); if (drag.over) keep(order); setDrag(null) }}>
        <thead><tr><th>{t('계정', 'Account')}</th><th>{t('한도', 'Limit')}</th>{roles && <th>{t('역할', 'Role')}</th>}<th className="ag-manage">{t('관리', 'Manage')}</th></tr></thead>
        {visible.map((r) => {
          const move: RowMove = { grip: (name) => grip(r.id, name), lifted: drag?.from === r.id, onOver: () => { if (drag && r.id !== drag.from && drag.over !== r.id) setDrag({ ...drag, over: r.id }) } }
          return r.list
            ? <ListRows key={r.id} kind={r.list.k} place={r.list.place} only={r.account} link={r.id === linkAt} roles={roles} move={move} onSaved={onSaved} />
            : r.device && <OtherDeviceRows key={r.id} d={r.device} at={r.at ?? 0} relay={relay} move={move} onSaved={onSaved} />
        })}
        {agentsAt !== 'other' && <GoogleRow key={agentsAt} roles={roles} {...(agentsAt === 'server' && { at: picked.label })} onSaved={onSaved} />}
        {multi && !visible.some((r) => r.account || r.device?.accounts.some(isAgent) || r.device?.jobs) && <tbody><tr><td colSpan={cols} className="muted" data-ui="계정 없음">{t('이 기기에 로그인한 Claude · Codex 계정이 없습니다.', 'No Claude or Codex account is signed in on this device.')}</td></tr></tbody>}
        <tfoot><tr><td colSpan={cols}>
          {!multi ? (cli.claude || cli.codex
            ? <Button data-ui="계정 추가" onClick={openAdd}>{t('＋ 계정 추가', '＋ Add account')}</Button>
            : <span className="muted">{t(`${HERE.ko}에 Claude Code · Codex가 없어 계정을 추가하지 못합니다.`, `Claude Code and Codex are not on ${HERE.en}, so accounts cannot be added.`)}</span>)
            : a.here && !(cli.claude || cli.codex) ? <span className="muted">{t(`${HERE.ko}에 Claude Code · Codex가 없어 계정을 추가하지 못합니다.`, `Claude Code and Codex are not on ${HERE.en}, so accounts cannot be added.`)}</span>
            : <span className="ag-foot">
              <Button data-ui="계정 추가" disabled={!!a.off} onClick={openAdd}>{a.here ? t(`＋ ${HERE.ko}에 계정 추가`, `＋ Add account on ${HERE.en}`) : t(`＋ ${picked.label}에 계정 추가`, `＋ Add account on ${picked.label}`)}</Button>
              <span className="muted">{a.off ?? (a.here ? t(`로그인 창이 ${HERE.ko}에서 열립니다.`, `The sign-in window opens on ${HERE.en}.`) : t('그 기기가 로그인을 열고, 로그인 주소를 이 표에 보냅니다.', 'That device opens the sign-in and sends its link to this table.'))}</span>
            </span>}
          {err && <span className="error-text"> {err}</span>}
        </td></tr></tfoot>
      </table>
    </div>
    <AcpAgents key={picked.key} at={agentsAt} name={name} nameEn={nameEn} onSaved={onSaved} />
    {adding && <AddAccountDialog cli={cli} busy={add.isPending} {...(multi && a.at && { at: a.at })} onClose={() => setAdding(false)} onAdd={(...a) => add.mutateAsync(sendAdd(...a))} />}
  </>)
}

/** 줄(계정 하나 = tbody 하나)의 손잡이와 끌기 */
interface RowMove { grip(name: string): ReactNode; lifted: boolean; onOver(): void }

/**
 * 한 목록의 계정 한 줄 (only = 그 계정의 id, 없으면 목록을 읽지 못한 까닭만). place: server = 서버를 쓰는 맥이 읽은 서버의 목록(보기만), here = 그 맥의 이 맥 목록, only = 서버가 없는 맥의 목록(곧 이 맥).
 * link = 역할 칸에 「대화 기본 설정 ›」 링크를 붙일 첫 줄
 */
function ListRows({ kind, place, only, link, roles, move, onSaved }: { kind: AccountKind; place: 'server' | 'here' | 'only'; only?: string; link: boolean; /** 역할 칸을 보임 (지금 대화가 도는 기기) */ roles: boolean; move: RowMove; onSaved(m: string): void }) {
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
  const cols = roles ? 4 : 3
  if (!s) return q.error ? <tbody><tr><td colSpan={cols} className="error-text">{q.error.message}</td></tr></tbody> : null
  const device = place === 'server' ? s.place?.server ?? t('서버', 'Server') : t(HERE.ko, HERE.En)
  const fromServer = (a: ClaudeAccountRow) => serverDevice && a.id !== DEFAULT_ACCOUNT ? (password: string) => devicesApi.removeAccount(serverDevice.name, kind, a.id, password).then(() => { void client.invalidateQueries({ queryKey: accountKey(kind, false) }); void client.invalidateQueries({ queryKey: qk.devices }) }) : undefined
  return (
    <tbody data-ui={kind === 'codex' ? 'Codex 계정' : 'Claude 계정'} className={move.lifted ? 'lifted' : undefined} onDragOver={move.onOver}>
      {s.accounts.filter((a) => a.id === only).map((a) => (
        <AccountRow key={a.id} kind={kind} a={a} back={!!s.old && !s.old.held && s.base === a.id} device={device} roles={roles} server={place === 'server'} mine={place !== 'server'}
          uses={place === 'here' ? [t(`「${HERE.ko}」 대화`, `"${HERE.En}" conversations`)] : usesOf(s, a.id)} link={link} grip={move.grip}
          busy={run.isPending} onRun={(f) => run.mutate(f)} onPut={(v) => { setErr(null); client.setQueryData(accountKey(kind, place === 'here'), v) }} onSaved={onSaved} onError={setErr} {...(place === 'server' && { onRemoteRemove: fromServer(a), ...(serverDevice && { remote: { name: serverDevice.name, done: () => void client.invalidateQueries({ queryKey: accountKey(kind, false) }) } }) })} />
      ))}
      {err && <tr><td colSpan={cols} className="error-text">{err}</td></tr>}
    </tbody>
  )
}

/** 계정 칸: 로고 · 이름(굵게) · 이름 수정(이 컴퓨터의 계정만, 12/26) · 요금제 태그, 아래 이메일. 기기 기본 로그인은 붙인 이름이 없으면 이메일 앞부분을 이름으로 */
function AccountCell({ kind, name, plan, sub, grip, onRename }: { kind: AccountKind; name: string; plan?: string; sub?: string; grip(name: string): ReactNode; onRename?(): void }) {
  return (
    <td>
      <span className="ag-name">{grip(name)}<AgentLogo agent={LOGO[kind]} /><b>{name}</b>{onRename && <IconButton sm data-ui="계정 이름 수정" data-tip={t('이름 수정', 'Rename')} aria-label={t(`이름 수정 — ${name}`, `Rename: ${name}`)} onClick={onRename}>{Icon.pencil}</IconButton>}{plan && <Tag>{plan}</Tag>}</span>
      {sub && <span className="ag-cell-sub">{sub}</span>}
    </td>
  )
}

function AccountRow({ kind, a, back, device, roles, server, mine, uses, link, grip, busy, onRun, onPut, onSaved, onError, onRemoteRemove, remote }: {
  kind: AccountKind; a: ClaudeAccountRow; device: string
  /** 로그아웃하면 전에 종류마다 고른 계정으로 돌아가는 기본 계정 (claudeAccounts.ts merged) */
  back: boolean
  /** 역할 칸을 보임 (12/8: 지금 대화가 도는 기기만) */
  roles: boolean; server: boolean; mine: boolean; uses: string[]; link: boolean; grip(name: string): ReactNode
  busy: boolean; onRun(f: () => Promise<ClaudeAccounts>): void; onPut(v: ClaudeAccounts): void; onSaved(m: string): void; onError(m: string): void
  /** 서버 줄의 빼기 (서버 컴퓨터가 바로 뺀다) */
  onRemoteRemove?: (password: string) => Promise<void>
  /** 서버 줄의 로그인 (12/2): 서버 컴퓨터의 이름과, 건 뒤 목록을 다시 받기 */
  remote?: { name: string; done(): void }
}) {
  const client = useQueryClient()
  const [code, setCode] = useState('')
  const api = ACCOUNT_API[kind]
  const base = a.id === DEFAULT_ACCOUNT
  // 콘솔로 더했는데 구독으로 로그인됨: 콘솔 로그인 화면이 구독 조직으로 이어졌다 (11/30 맥 시험). 다시 로그인해 크레딧이 있는 조직을 고른다
  const mismatch = a.type === 'console' && a.billing === 'subscription'
  const isConsole = a.type === 'console' || a.billing === 'console'
  /** 앱 비밀번호를 넣고 이 계정의 일 하나를 한다. 했으면 true */
  const secure = (o: Omit<AskPassword, 'run'>, call: (password: string) => Promise<ClaudeAccounts>) =>
    askPassword({ ...o, run: async (password) => onPut(await call(password)) }).catch((e: Error) => { onError(e.message); return false })
  const login = () => void secure({
    title: t(`「${a.name}」 계정에 로그인할까요?`, `Sign in to "${a.name}"?`), ok: t('로그인', 'Sign in'), kept: t('로그인하지 않았습니다.', 'You were not signed in.'),
    hint: t('브라우저가 열리면 그 계정으로 로그인합니다.', 'When the browser opens, sign in with that account.'),
  }, (password) => api.login(a.id, password))
  const setLimit = (limit: number | null) => secure({
    title: t(`「${a.name}」 월 한도를 바꿀까요?`, `Change the monthly limit of "${a.name}"?`), ok: t('저장', 'Save'), kept: t('월 한도는 그대로입니다.', 'The limit is unchanged.'),
    hint: limit === null ? t('적은 한도를 지웁니다.', 'This clears the limit.') : t(`월 한도를 ${limit}달러로 적습니다.`, `Sets the monthly limit to $${limit}.`),
  }, (password) => api.setLimit(a.id, limit, password))
  const remove = async () => {
    if (!await secure({ danger: true, kept: t('계정은 그대로입니다.', 'The account is unchanged.'), title: t(`「${a.name}」 계정을 제거할까요?`, `Remove the account "${a.name}"?`), hint: t('이 앱에서 그 계정을 로그아웃하고 로그인 폴더를 지웁니다. 대화와 기록은 그대로이고, 그 계정을 쓰던 대화 종류는 기본 계정으로, 기본 계정이었으면 이 컴퓨터 계정으로 돕니다.', 'Signs that account out of this app and deletes its sign-in folder. Conversations and records stay; kinds of conversations that used it go back to the default account, or to the account of this computer if it was the default.'), ok: t('삭제', 'Delete') }, (password) => api.remove(a.id, password))) return
    onSaved(t(`「${a.name}」 계정을 제거했습니다`, `Removed "${a.name}"`))
  }
  const fallback = a.email?.split('@')[0] ?? t('기본 로그인', 'Default sign-in')
  const name = base && !a.named ? fallback : a.name
  /** 로그아웃만 (12/26 피드백): 줄은 남아 다시 로그인할 수 있다 */
  const logout = async () => {
    const tool = kind === 'codex' ? 'codex' : 'claude'
    if (!await secure({
      danger: true, title: t(`「${name}」 계정에서 로그아웃할까요?`, `Sign out of "${name}"?`), ok: t('로그아웃', 'Sign out'), kept: t('로그인은 그대로입니다.', 'You are still signed in.'),
      hint: `${base ? t(`${HERE.ko}의 기본 로그인을 지웁니다. 터미널의 ${tool}도 함께 로그아웃됩니다.`, `Removes the default sign-in of ${HERE.en}. ${tool} in the terminal is signed out too.`) : t('계정은 표에 남고, 「로그인」으로 다시 로그인할 수 있습니다.', 'The account stays in the table, and you can sign in again with Sign in.')} ${back
        ? t('대화와 기록은 그대로입니다. 전에 대화 종류마다 고른 계정이 있어, 그 종류의 대화는 그 계정으로 돕니다. 콘솔 계정이면 쓴 만큼 돈이 듭니다.', 'Conversations and records stay. You picked accounts per kind of conversation before, so those kinds go back to them. A Console account bills by usage.')
        : t('대화와 기록은 그대로입니다. 이 계정을 쓰는 대화는 다시 로그인하거나 다른 계정을 고를 때까지 답하지 못합니다.', 'Conversations and records stay. Conversations that use this account cannot answer until you sign in again or pick another account.')}`,
    }, (password) => api.logout(a.id, password))) {
      // 못 했다고 답했어도 로그인이 일부 빠졌을 수 있다: 줄을 다시 읽는다
      void client.invalidateQueries({ queryKey: accountKey(kind) })
      return
    }
    void client.invalidateQueries({ queryKey: qk.agentKinds })
    if (kind === 'codex') void client.invalidateQueries({ queryKey: qk.codex })
    onSaved(t(`「${name}」 계정에서 로그아웃했습니다`, `Signed out of "${name}"`))
  }
  const rename = async () => {
    const v = await askText({
      title: t('계정 이름 수정', 'Rename account'), label: t('계정 이름', 'Account name'), initial: name, ok: t('저장', 'Save'),
      ...(base && { optional: true, placeholder: fallback }),
      hint: base ? t('이 앱에 보이는 이름만 바뀝니다. 비우면 이메일 앞부분을 보입니다.', 'Only the name shown in this app changes. Leave it empty to show the part of the email before @.') : t('이 앱에 보이는 이름만 바뀝니다. 로그인은 그대로입니다.', 'Only the name shown in this app changes. The sign-in stays.'),
      note: (x) => x.trim().length > NAME_MAX ? t(`앞의 ${NAME_MAX}자만 저장합니다.`, `Only the first ${NAME_MAX} characters are saved.`) : undefined,
    })
    if (v === null || v.trim() === name) return
    onRun(() => api.rename(a.id, v.trim().slice(0, NAME_MAX)))
  }
  const sub = [a.email ?? (a.login ? undefined : server ? t('서버에서 로그인하지 않았습니다', 'Not signed in on the server') : t('로그인하지 않았습니다', 'Not signed in')), base ? t('기기 기본 로그인', 'Default sign-in on the device') : undefined].filter(Boolean).join(' · ')
  const signing = mine && a.signing && !a.signing.error
  return (<>
    <tr data-ui={kind === 'codex' ? 'Codex 계정 줄' : 'Claude 계정 줄'} data-ui-item={name}>
      <AccountCell kind={kind} name={name} plan={a.plan ?? (isConsole ? t('콘솔', 'Console') : undefined)} sub={sub} grip={grip} {...(mine && (!base || a.login) && { onRename: () => void rename() })} />
      <td>
        {a.login && !mismatch && (a.spend ? <SpendBar s={a.spend} {...(a.type === 'console' && mine && { onLimit: setLimit })} /> : <Limits l={a.limits} kind={kind} one />)}
      </td>
      {roles && <td>
        <span className="ag-cell-sub" data-ui="계정 쓰임">{uses.length ? uses.join(' · ') : t('쓰임 없음', 'Not used')}</span>
        {link && <TextButton sm className="ag-cell-link" href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('대화 기본 설정 ›', 'Conversation defaults ›')}</TextButton>}
      </td>}
      <td className="ag-manage">
        {!mine ? (onRemoteRemove
          ? <span className="setup-acts">
            {remote && (!a.login || a.signing?.error) && !(a.signing && !a.signing.error) && <RemoteLoginButton device={remote.name} kind={kind} id={a.id} onDone={remote.done} onError={onError} />}
            <RemoveOther name={a.name} device={device} now onRemove={onRemoteRemove} onSaved={onSaved} onError={onError} />
          </span>
          : <span className="muted">{t('그 기기에서', 'On that device')}</span>)
          : base ? <span className="setup-acts ag-acts-base">
            {a.login && <Button data-ui="계정 로그아웃" onClick={() => void logout()}>{t('로그아웃', 'Sign out')}</Button>}
            <ThisComputerAction kind={kind} login={a.login} onSaved={onSaved} onError={onError} />
          </span>
          : <span className="setup-acts">
            {(!a.login || mismatch || a.signing?.error) && !signing && <Button disabled={busy} onClick={login}>{t('로그인', 'Sign in')}</Button>}
            {a.login && !signing && <Button data-ui="계정 로그아웃" onClick={() => void logout()}>{t('로그아웃', 'Sign out')}</Button>}
            <IconButton data-tip={t('계정 제거', 'Remove account')} aria-label={t('계정 제거', 'Remove account')} onClick={() => void remove()}>{Icon.trash}</IconButton>
          </span>}
      </td>
    </tr>
    {!mine && remote && a.signing && <tr className="ag-extra"><td colSpan={roles ? 4 : 3}><RemoteSignRow target={remote.name} device={device} kind={kind} id={a.id} signing={a.signing} onDone={remote.done} onSaved={onSaved} onError={onError} /></td></tr>}
    {mine && (signing || mismatch || a.signing?.error || base) && <ExtraRow cols={roles ? 4 : 3} kind={kind} a={a} base={base} mismatch={mismatch} signing={!!signing} code={code} setCode={setCode} busy={busy} onRun={onRun} onSaved={onSaved} />}
  </>)
}

/** 기기 이름 앞의 점: 켜짐(초록) · 꺼짐. 표 위 고른 기기 줄 (12/8) */
const DeviceName = ({ name, on, server, bold }: { name: string; on: boolean; server?: boolean; bold?: boolean }) => (
  <span className="ag-device">
    <span className={`g ${on ? 'solved' : 'stopped'}`} role="img" aria-label={on ? t('켜짐', 'On') : t('꺼짐', 'Off')} />
    {bold ? <b>{name}</b> : name}{server && <span className="muted"> · {t('서버', 'Server')}</span>}
  </span>
)

/** 줄 아래 한 줄 (표 안에서 이어지는 흐름): 로그인 중 코드 넣기 · 콘솔 어긋남 · 로그인 오류 · 기기 기본 로그인의 안내(깔기 · ChatGPT로 연결) */
function ExtraRow({ cols, kind, a, base, mismatch, signing, code, setCode, busy, onRun, onSaved }: {
  cols: number; kind: AccountKind; a: ClaudeAccountRow; base: boolean; mismatch: boolean; signing: boolean; code: string; setCode(v: string): void
  busy: boolean; onRun(f: () => Promise<ClaudeAccounts>): void; onSaved(m: string): void
}) {
  const hint = base ? <BaseHint kind={kind} login={a.login} onSaved={onSaved} /> : null
  if (!signing && !mismatch && !a.signing?.error && !hint) return null
  const api = ACCOUNT_API[kind]
  return (
    <tr className="ag-extra"><td colSpan={cols}>
      {hint}
      {mismatch && <span className="error-text acct-mismatch" data-ui="콘솔 로그인 어긋남">{t('콘솔이 아니라 Claude 구독으로 로그인되었습니다. 「로그인」을 다시 누르고, 브라우저에서 크레딧이 있는 콘솔 조직을 고르세요.', 'Signed in with a Claude subscription, not the Console. Press Sign in again and pick the Console organization that has the credits in the browser.')}</span>}
      {signing && <span className="ac-acct-signing">
        {t('브라우저에서 로그인하는 중입니다.', 'Signing in in the browser.')}
        {a.signing?.url && <> <TextButton href={a.signing.url} target="_blank" rel="noreferrer">{t('브라우저가 열리지 않았으면 여기', 'If no browser opened, here')}</TextButton></>}
        {kind === 'claude' && <span className="ac-acct-code">
          <input className="input" value={code} placeholder={t('브라우저가 보여 준 코드', 'Code shown in the browser')} aria-label={t('로그인 코드', 'Sign-in code')} onChange={(e) => setCode(e.target.value)} />
          <Button disabled={!code.trim() || busy} onClick={() => { onRun(() => api.code(a.id, code)); setCode('') }}>{t('코드 넣기', 'Enter code')}</Button>
        </span>}
      </span>}
      {a.signing?.error && <span className="error-text"> {a.signing.error}</span>}
    </td></tr>
  )
}

/** 이 컴퓨터의 그 에이전트 (깔렸는지 · 로그인했는지). Claude는 claude-code */
const useThisComputer = (kind: AccountKind) => useAgentKinds(true)?.find((k) => k.id === (kind === 'codex' ? 'codex' : 'claude-code'))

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
 * 이미 로그인했으면(login) 같은 길의 이름이 「다른 계정으로」 (12/26 피드백: 「터미널에서 로그인」은 바꾸기로 보이지 않았다).
 * 터미널을 쓸 수 없는 화면이면 Claude는 안내 글, Codex는 그 전의 「다른 계정으로」. 깔리지 않았으면 깔 명령 복사
 */
function ThisComputerAction({ kind, login, onSaved, onError }: { kind: AccountKind; login: boolean; onSaved(m: string): void; onError(m: string): void }) {
  const client = useQueryClient()
  const terminal = useTerminalAvailable()
  const [switching, setSwitching] = useState(false)
  const k = useThisComputer(kind)
  if (!k) return null
  // Codex가 없거나 ChatGPT 연결 전이면 줄 아래의 「ChatGPT로 연결」
  if (kind === 'codex' && (!k.installed || k.login !== true)) return null
  if (!k.installed && !k.bundled) return k.install ? <CopyCommandButton text={k.install} onSaved={onSaved} /> : null
  /** 앱 비밀번호를 확인한 뒤에만 터미널에 명령을 넣는다 (D5) */
  const inTerminal = () => {
    const tool = kind === 'codex' ? 'Codex' : 'Claude'
    askPassword({
      title: login ? t(`${tool}의 기본 로그인을 다른 계정으로 바꿀까요?`, `Switch the default ${tool} sign-in to another account?`) : t(`터미널에서 ${tool}에 로그인할까요?`, `Sign in to ${tool} in the terminal?`), ok: t('터미널 열기', 'Open terminal'), kept: t('로그인은 그대로입니다.', 'The sign-in is unchanged.'),
      hint: `${t('앱 안 터미널에 로그인 명령을 넣습니다. 확인하고 Enter를 누르세요.', 'This puts the sign-in command in the app\'s terminal. Check it, then press Enter.')}${login ? t(' 브라우저에서 새 계정으로 로그인하면 바뀝니다. 터미널에서 쓰는 계정도 함께 바뀝니다.', ' It switches once you sign in with the new account in the browser. The account the terminal uses changes too.') : ''}`, run: passwordApi.check,
    }).then((ok) => { if (ok) putInTerminal(LOGIN_CMD[kind]) }, (e: Error) => onError(e.message))
  }
  if (terminal && login) return <TextButton sm data-ui="다른 계정으로" title={t('앱 안 터미널에 로그인 명령을 넣습니다. 확인하고 Enter를 누르세요', 'Puts the sign-in command in the app\'s terminal. Check it, then press Enter')} onClick={inTerminal}>{t('다른 계정으로 ›', 'Switch account ›')}</TextButton>
  if (terminal) return <Button data-ui="터미널에서 로그인" title={t('앱 안 터미널에 로그인 명령을 넣습니다. 확인하고 Enter를 누르세요', 'Puts the sign-in command in the app\'s terminal. Check it, then press Enter')} onClick={inTerminal}>{t('터미널에서 로그인', 'Sign in in terminal')}</Button>
  const other = async () => {
    setSwitching(true)
    try {
      if (!await askPassword({
        title: t('다른 ChatGPT 계정으로 바꿀까요?', 'Switch to another ChatGPT account?'), ok: t('다른 계정으로', 'Switch account'), kept: t('로그인은 그대로입니다.', 'The sign-in is unchanged.'),
        hint: t('Codex에서 로그아웃하고 로그인 화면을 브라우저에 엽니다.', 'This signs out of Codex and opens the sign-in page in the browser.'), run: settingsApi.switchCodex,
      })) return
      await Promise.all([client.invalidateQueries({ queryKey: qk.agentKinds }), client.invalidateQueries({ queryKey: qk.codexAccounts })])
      onSaved(t('Codex에서 로그아웃했습니다. 열린 브라우저에서 다른 ChatGPT 계정으로 로그인하세요', 'Signed out of Codex. Sign in with another ChatGPT account in the browser that opened'))
    } catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setSwitching(false) }
  }
  return kind === 'codex'
    ? <TextButton sm data-ui="다른 계정으로" disabled={switching} onClick={() => void other()}>{t('다른 계정으로 ›', 'Switch account ›')}</TextButton>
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
        <tr key={`${d.name}-jobs`} className="ag-extra" data-ui="다른 기기 계정 일"><td colSpan={3}>
          {d.jobs ? <span className="muted">{t(`${d.label ?? d.name}가 받는 중입니다 (켜져 있으면 1분 안).`, `Waiting for ${d.label ?? d.name} to take it (within a minute when on).`)}</span>
            : <span className="error-text">{t(`${d.label ?? d.name}: `, `${d.label ?? d.name}: `)}{d.jobError}</span>}
        </td></tr>,
      ] : []), ...d.accounts.filter(isAgent).slice(at, at + 1).flatMap((a, i) => [
        <tr key={`${d.name}-${i}`} className={d.online ? undefined : 'off'} data-ui="기기 계정" data-ui-item={d.label ?? d.name}>
          <AccountCell kind={a.kind} name={a.name ?? t('기본 로그인', 'Default sign-in')} plan={a.plan} sub={a.off && !a.signing ? t('로그인하지 않았습니다', 'Not signed in') : undefined} grip={move.grip} />
          <td><Limits l={a.limits} kind={a.kind} one /></td>
          <td className="ag-manage">{a.id && relay
            ? (d.removing?.some((r) => r.kind === a.kind && r.id === a.id)
              ? <span className="muted" data-ui="계정 빼는 중">{t('빼는 중 · 그 기기가 다음에 알릴 때', 'Removing · when that device next checks in')}</span>
              : <span className="setup-acts">
                {d.online && (a.off || a.signing?.error) && !(a.signing && !a.signing.error) && <RemoteLoginButton device={d.name} kind={a.kind} id={a.id} onDone={done} onError={setErr} />}
                <RemoveOther name={a.name ?? a.id} device={d.label ?? d.name} online={d.online} onRemove={(password) => devicesApi.removeAccount(d.name, a.kind, a.id ?? '', password).then((v) => { client.setQueryData(qk.devices, v) })} onSaved={onSaved} onError={setErr} />
              </span>)
            : <span className="muted">{t('그 기기에서', 'On that device')}</span>}</td>
        </tr>,
        ...(a.id && a.signing ? [<tr key={`${d.name}-${i}-sign`} className="ag-extra"><td colSpan={3}><RemoteSignRow target={d.name} device={d.label ?? d.name} kind={a.kind} id={a.id} signing={a.signing} onDone={done} onSaved={onSaved} onError={setErr} /></td></tr>] : []),
      ])]}
      {err && <tr><td colSpan={3} className="error-text">{err}</td></tr>}
    </tbody>
  )
}

/** 기기 목록 (서버 줄 · 다른 기기 줄이 함께 쓴다) */
function useDevices(on = true) {
  // 다른 기기에 로그인을 건 동안(그 기기가 받는 중 · 로그인 중)은 3초마다 (12/2)
  return useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, enabled: on, refetchInterval: (q) => watchingJobs() || q.state.data?.devices.some((d) => d.jobs || d.accounts.some((a) => a.signing && !a.signing.error)) ? 3000 : 60_000 }).data
}

/**
 * 다른 기기 · 서버의 계정 빼기 단추 (12/2 「다른 기기 계정 빼기」). now = 서버 컴퓨터라 바로 빠짐, 아니면 그 기기가 다음에 서버에 알릴 때(켜져 있으면 1분 안) 빠진다.
 * 확인 창에 무엇이 남는지 적는다 (되돌릴 수 없는 지우기)
 */
function RemoveOther({ name, device, now, online = true, onRemove, onSaved, onError }: { name: string; device: string; now?: boolean; online?: boolean; onRemove(password: string): Promise<void>; onSaved(m: string): void; onError(m: string): void }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    const when = now ? t('바로 뺍니다.', 'It is removed right away.') : online ? t('그 기기가 다음에 서버에 알릴 때(1분 안) 뺍니다.', 'It is removed when that device next checks in with the server (within a minute).') : t('그 기기는 꺼져 있습니다. 다시 켜져 서버에 알릴 때 뺍니다.', 'That device is off. It is removed when it is back on and checks in.')
    setBusy(true)
    try {
      if (!await askPassword({ danger: true, kept: t('계정은 그대로입니다.', 'The account is unchanged.'), run: onRemove, title: t(`${device}의 「${name}」 계정을 제거할까요?`, `Remove the account "${name}" on ${device}?`), hint: t(`${when} 그 기기에서 그 계정을 로그아웃하고 로그인 폴더를 지웁니다. 대화와 기록은 그대로이고, 그 계정을 쓰던 대화 종류는 그 기기의 기본 계정으로 돕니다. 다시 쓰려면 그 기기에서 계정을 추가합니다.`, `${when} It signs that account out on that device and deletes its sign-in folder. Conversations and records stay; kinds of conversations that used it go back to that device's default account. To use it again, add it on that device.`), ok: t('삭제', 'Delete') })) return
      onSaved(now ? t(`${device}에서 「${name}」 계정을 제거했습니다`, `Removed "${name}" on ${device}`) : t(`${device}의 「${name}」 계정 빼기를 걸었습니다. 그 기기가 다음에 알릴 때 빠집니다`, `Removal of "${name}" on ${device} is queued. It goes when that device next checks in`))
    } catch (e) { onError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return <span className="setup-acts"><IconButton data-ui="다른 기기 계정 제거" data-tip={t('계정 제거', 'Remove account')} aria-label={t('계정 제거', 'Remove account')} disabled={busy} onClick={() => void go()}>{Icon.trash}</IconButton></span>
}
