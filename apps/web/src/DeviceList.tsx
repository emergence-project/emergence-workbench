import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi } from './api/agentChats'
import { api, devicesApi, type ChatPlace, type Device, type DeviceAccount, type Devices, type DeviceServer } from './api'
import { PasswordError } from './api/http'
import { askPassword } from './appPassword'
import { relativeTime } from './format'
import { plural, t } from './i18n'
import { PhoneDeviceRows, usePhoneHere } from './PhoneLinks'
import { qk } from './queries'
import { flash } from './flash'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Switch } from './parts/SetRow'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { Button, TextButton } from './parts/Button'

/**
 * 설정 › 기기 관리 (11/20 사용자 "클로드 기기관리처럼", "설정에서 관리", "기기 관리로 하자"): 이 앱을 쓰는 컴퓨터마다 한 줄.
 * 다른 컴퓨터는 개인 저장소에 올린 마지막 값이다 (1시간마다 맞춤, 서버 devices.ts).
 * 2단계 (11/20 "진행하자"): 한 컴퓨터를 서버로 정하면 다른 컴퓨터가 1분마다 알려 실시간으로 보이고, 기기마다 로그아웃을 건다 (서버 deviceServer.ts)
 *
 * 다음 단계 규칙 (11/20 사용자 "그러면 그렇게하자"): 컴퓨터마다 쓸 계정을 여기서 고르게 되더라도
 * 로그인은 설정 › 에이전트 › 계정에서만 한다. 여기서는 설정 › 에이전트 › 계정에 이미 등록된 계정 가운데 고르기만 하고, 로그인 버튼을 두지 않는다
 */
export function DeviceList() {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.devices, queryFn: devicesApi.get, refetchInterval: (s) => (s.state.data?.server ? 60_000 : 5 * 60_000) })
  const run = useMutation({ mutationFn: (f: () => Promise<Devices>) => f(), onSuccess: (v) => client.setQueryData(qk.devices, v) })
  const d = q.data
  /** 비밀번호가 틀리면 창에 남고, 다른 오류면 창을 닫고 아래의 오류 줄에 보인다 (Tailscale의 허락 링크를 누를 수 있게) */
  // 부른 뒤의 답만 맡긴다: 비밀번호를 쥔 함수를 넘기면 react-query가 한동안 갖고 있는다
  const secured = (sent: Promise<Devices>) => run.mutateAsync(() => sent).catch((e: unknown) => { if (e instanceof PasswordError) { run.reset(); throw e } })
  const logout = (x: Device) => void askPassword({
    title: t(`${x.label ?? x.name}에서 로그아웃할까요?`, `Sign out on ${x.label ?? x.name}?`),
    hint: t('그 컴퓨터가 다음에 서버에 알릴 때(켜져 있으면 1분 안) GitHub · 구글 로그인과 더한 Claude · Codex 계정을 뺍니다. 그 컴퓨터의 기본 Claude Code · Codex 로그인과 연구 파일은 남습니다.', 'The next time that computer reports to the server (within a minute if it is on), it signs out of GitHub and Google and removes the Claude and Codex accounts you added. Its default Claude Code and Codex sign-in and its research files stay.'),
    ok: t('로그아웃', 'Sign out'), danger: true, kept: t('그 컴퓨터의 로그인은 그대로입니다.', 'The sign-ins on that computer are unchanged.'),
    run: (password) => secured(devicesApi.logout(x.name, password)),
  }).catch(() => undefined)
  /** 목록에서 제거 (2027-01-01): 줄만 숨기므로 묻지 않고, 알림에서 되돌린다 (프로젝트의 「목록에서 제거」와 같은 방식) */
  const remove = (x: Device) => run.mutate(() => devicesApi.remove(x.name), { onSuccess: () => flash(t(`「${x.label ?? x.name}」을(를) 목록에서 제거했습니다`, `Removed "${x.label ?? x.name}" from the list`), { label: t('되돌리기', 'Undo'), run: () => run.mutate(() => devicesApi.restore(x.name)) }) })
  const makeServer = () => void askPassword({
    title: t('이 기기를 서버로 정할까요?', 'Make this device the server?'), ok: t('서버로', 'Make server'), kept: t('서버는 그대로입니다.', 'The server is unchanged.'),
    hint: t('다른 컴퓨터가 이 기기에 알리는 데 쓸 새 열쇠를 만듭니다.', 'This makes a new key that other computers use to report to this device.'),
    run: (password) => secured(devicesApi.makeServer(password)),
  }).catch(() => undefined)
  const me = d?.devices.find((x) => x.this)
  const phoneHere = usePhoneHere()
  // 서버와 계약 번호가 달라 읽기만인가 (11/29): 에이전트 패널 맨 위와 같은 값
  const place = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: 60_000 }).data
  // 「닿으면 서버 화면으로 열기」 (1단계, 11/30): 이 컴퓨터 설정. 상단바 연결 표시도 같은 값을 읽는다
  const openSet = useMutation({ mutationFn: devicesApi.setOpenServer, onSuccess: (v) => client.setQueryData(qk.chatPlace, v) })
  return (<>
    <h3 className="set-h3">{t('이 앱을 쓰는 기기', 'Devices using this app')}</h3>
    {/* 무엇을 보내고 언제 맞추는지는 소개 › 설정 › 기기 관리에 (11/29 결정 안 A: 설명은 한 줄) */}
    <p className="set-desc">{d?.server
      ? t('다른 컴퓨터가 1분마다 서버에 알립니다. 열쇠는 보내지 않습니다.', 'Other computers report to the server every minute, never keys.')
      : t('다른 컴퓨터는 1시간쯤 늦을 수 있습니다. 열쇠는 올리지 않습니다.', 'Other computers can be an hour old. Keys are never uploaded.')}</p>
    {d && <ServerRow server={d.server} me={me} busy={run.isPending} onMake={makeServer} readOnly={readOnlyText(place, true)}
      openServer={place?.remote ? { on: place.open, set: (on) => openSet.mutate(on), busy: openSet.isPending } : undefined} />}
    {openSet.error && <p className="set-desc error-text">{openSet.error.message}</p>}
    {run.error && <p className="set-desc error-text">{withLink(run.error.message)}</p>}
    <div className="setup set-rows dev-list" data-ui="기기 목록">
      {/* 칸 셋짜리 줄(setup-row)에 두면 글이 첫 칸(점 자리, 12px)에 들어가 한 글자씩 세로로 끊겼다 (11/27) */}
      {!d ? <p className={`setup-msg ${q.error ? 'error-text' : 'muted'}`}>{q.error ? t(`기기 목록을 읽지 못했습니다: ${q.error.message}`, `Could not read the device list: ${q.error.message}`) : t('읽는 중…', 'Reading…')}</p>
        : d.devices.map((x) => <DeviceRow key={x.name} d={x} phoneHere={phoneHere} differs={versionDiffers(x, me)} onUpdate={d.server && canUpdateNow(x, me) ? () => run.mutate(() => devicesApi.update(x.name)) : undefined} onLogout={d.server && !x.this && !x.logout ? () => logout(x) : undefined} onCancel={d.server && !x.this && x.logout ? () => run.mutate(() => devicesApi.cancelLogout(x.name)) : undefined} onRemove={canRemove(x) ? () => remove(x) : undefined} busy={run.isPending} />)}
      <PhoneDeviceRows me={me?.label ?? me?.name ?? t('이 컴퓨터', 'This computer')} />
    </div>
    {d && !d.shared && <p className="muted set-desc">{t('개인 저장소와 맞추지 않아 이 컴퓨터만 보입니다.', 'Only this computer: no personal repository is synced.')}</p>}
  </>)
}

/** 오류 글 끝의 Tailscale 허락 주소(https://login.tailscale.com/…)는 눌러 열 수 있게 링크로 */
function withLink(msg: string) {
  const m = msg.match(/https:\/\/login\.tailscale\.com\/\S+/)
  if (!m) return msg
  const [before, after] = [msg.slice(0, m.index), msg.slice((m.index ?? 0) + m[0].length)]
  return <>{before}<TextButton href={m[0]} target="_blank" rel="noreferrer">{t('허락하러 가기', 'Open Tailscale')}</TextButton>{after}</>
}

const KIND: Record<DeviceAccount['kind'], string> = { github: 'GitHub', claude: 'Claude', codex: 'Codex', google: t('구글', 'Google') }
const accountName = (a: DeviceAccount) => [KIND[a.kind], a.name, a.plan].filter(Boolean).join(' · ')

/** 서버 줄: 어느 컴퓨터가 서버인가, 이 컴퓨터가 서버에 닿았는가, 이 컴퓨터를 서버로 */
function ServerRow({ server, me, busy, onMake, readOnly, openServer }: { server: DeviceServer | null; me: Device | undefined; busy: boolean; onMake(): void; readOnly?: string | null
  /** 서버가 다른 컴퓨터일 때만: 「닿으면 서버 화면으로 열기」 */
  openServer?: { on: boolean; set(on: boolean): void; busy: boolean } }) {
  const name = server ? server.label ?? server.machine : null
  const reach = !server || server.this ? null
    : server.error ? <span className="error-text">{t(`닿지 못함: ${server.error}`, `Not reached: ${server.error}`)}</span>
    : server.reached ? <span>{t(`마지막 알림 ${relativeTime(Date.parse(server.reached))}`, `Last report ${relativeTime(Date.parse(server.reached))}`)}</span>
    : <span>{t('아직 알리지 않음', 'Not reported yet')}</span>
  return (
    <div className="setup set-rows dev-server" data-ui="서버 컴퓨터">
      <div className="setup-row">
        <span aria-hidden />
        <div className="setup-main">
          <div className="set-name">{t('서버', 'Server')}</div>
          <div className="setup-desc dev-meta">
            {server ? <span>{name}{server.this && t(' (이 기기)', ' (this device)')}</span> : <span>{t('정하지 않음. 늘 켜 두는 컴퓨터를 서버로 정하세요.', 'Not set. Make an always-on computer the server.')}</span>}
            {reach}
            {readOnly && <span className="dev-differs" data-ui="서버 읽기만">{readOnly}</span>}
          </div>
        </div>
        {!server?.this && me && <Button disabled={busy} onClick={onMake}>{busy ? t('켜는 중…', 'Turning on…') : t('이 기기를 서버로', 'Make this device the server')}</Button>}
      </div>
      {openServer && <div className="setup-row" data-ui="서버 화면으로 열기">
        <span aria-hidden />
        <div className="setup-main">
          <div className="set-name">{t('닿으면 서버 화면으로 열기', 'Open the server screen when reachable')}</div>
          <div className="setup-desc">{t('창을 열 때 서버에 닿으면 서버의 화면으로 넘어갑니다.', 'When the window opens and the server is reachable, show the server screen.')}</div>
        </div>
        <Switch on={openServer.on} disabled={openServer.busy} label={t('닿으면 서버 화면으로 열기', 'Open the server screen when reachable')} onChange={openServer.set} />
      </div>}
    </div>
  )
}


/** 앱 버전이 이 기기와 다른가 (둘 다 알 때만). 버전이 어긋나면 서버에서 도는 대화 화면이 맞지 않을 수 있다 (11/21 맥북의 빈 화면) */
export const versionDiffers = (d: Pick<Device, 'version' | 'this'>, me: Pick<Device, 'version'> | undefined): boolean => !d.this && !!d.version && !!me?.version && d.version !== me.version
/** 앱 버전을 읽는 말로 (11/21): 마지막 업데이트 번호와 시각 "#622 · 11/21 07:58". 이 기기가 모르는 커밋이면 해시 그대로 */
export function versionName(d: Pick<Device, 'version' | 'build'>): string {
  const b = d.build
  if (!b) return d.version ?? ''
  const at = new Date(b.at)
  const when = Number.isNaN(at.getTime()) ? '' : `${at.getMonth() + 1}/${at.getDate()} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  return [b.pr ? `#${b.pr}` : d.version, when].filter(Boolean).join(' · ')
}
/** 이 기기와 얼마나 다른가: "업데이트 12개 남음" · "3개 앞섬". 모르면 "버전 다름" */
export function versionGap(d: Pick<Device, 'build'>): string {
  const b = d.build
  if (b && b.behind > 0 && b.ahead === 0) return t(`업데이트 ${b.behind}개 남음`, `${plural(b.behind, 'update')} behind`)
  if (b && b.ahead > 0 && b.behind === 0) return t(`업데이트 ${b.ahead}개 앞섬`, `${plural(b.ahead, 'update')} ahead`)
  return t('버전 다름', 'Different version')
}
/**
 * 「지금 업데이트」를 보낼 수 있는 기기인가 (11/29 0½단계): 켜져 있고(다음 알림에 받는다), 그 말을 알아듣는 버전이고(알림에 계약 번호가 있다),
 * 새 버전을 받아 두고 대화를 기다리는 중이거나 이 기기보다 옛 버전이다. 이미 걸어 두었으면 다시 누르지 않는다
 */
export function canUpdateNow(d: Pick<Device, 'this' | 'online' | 'contract' | 'update' | 'waiting' | 'version' | 'build'>, me: Pick<Device, 'version'> | undefined): boolean {
  if (d.this || !d.online || d.contract === undefined || d.update) return false
  const newer = !!d.build && d.build.ahead > 0 && d.build.behind === 0
  return !!d.waiting || (versionDiffers(d, me) && !newer)
}
/** 목록에서 제거할 수 있는 줄: 꺼진 다른 기기, 서버 빼고 (서버 removedDevices.ts의 removable과 같다) */
export const canRemove = (d: Pick<Device, 'this' | 'server' | 'online'>): boolean => !d.this && !d.server && !d.online
/** 기기 줄의 「대화 n개를 기다리는 중 · 언제부터」. 기다리는 대화가 0이면(막 끝남) 곧 다시 시작한다 (AppUpdate.tsx의 대기 줄과 같은 꼴) */
export function waitingText(w: NonNullable<Device['waiting']>): string {
  return w.chats > 0
    ? t(`대화 ${w.chats}개를 기다리는 중 · ${relativeTime(Date.parse(w.since))}부터`, `Waiting for ${plural(w.chats, 'conversation')} · since ${relativeTime(Date.parse(w.since))}`)
    : t('곧 다시 시작', 'Restarting shortly')
}
/** 「지금 업데이트」가 무엇을 끊는지 (AppUpdate.tsx 「지금 다시 시작」과 같은 말). server = 대상이 서버 컴퓨터 (알림을 기다리지 않고 바로 한다) */
export function updateNowTitle(server: boolean): string {
  const when = server ? t('서버가 바로', 'The server at once') : t('그 컴퓨터가 다음에 서버에 알릴 때(1분 안)', 'On its next report to the server (within a minute) that computer')
  return t(
    `${when} 새 버전을 받아, 일하는 대화와 처리 중인 일을 기다리지 않고 다시 시작합니다. 돌던 차례는 다시 켜진 뒤 이어 가고, 허락 카드는 남아 답하면 이어 갑니다. 뒤에서 돌던 계산은 끊깁니다. 새 버전이 없으면 아무 일도 없습니다`,
    `${when} pulls the new version and restarts without waiting for working conversations or work in progress. Running turns resume after the restart, permission cards stay and continue once answered, and background runs stop. Nothing happens if there is no new version`,
  )
}
/** 서버와 계약 번호가 달라 이 기기가 서버의 상태를 읽기만 할 때의 한 줄 (서버 sharedContract.ts와 같은 뜻). 아니면 null */
export function readOnlyText(p: Pick<ChatPlace, 'readOnly' | 'server'> | undefined, onDevices = false): string | null {
  if (!p?.readOnly) return null
  const name = p.server?.label ?? p.server?.machine ?? t('서버', 'the server')
  // 기기 관리 화면에서는 그 줄이 바로 아래에 있다
  if (onDevices && p.readOnly.older === 'server') return t(`${name}의 앱이 이 기기보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 아래 ${name} 줄에서 「지금 업데이트」를 보내세요`, `The app on ${name} is older than this device's, so conversations and settings on the server are read-only here. Send "Update now" from the ${name} row below`)
  return p.readOnly.older === 'here'
    ? t(`이 기기의 앱이 ${name}보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 설정 › 앱 기본정보에서 이 기기를 업데이트하세요`, `This device's app is older than ${name}, so conversations and settings on the server are read-only here. Update this device under Settings › About this app`)
    : t(`${name}의 앱이 이 기기보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 설정 › 여러 기기로 쓰기의 ${name} 줄에서 「지금 업데이트」를 보내세요`, `The app on ${name} is older than this device's, so conversations and settings on the server are read-only here. Send "Update now" from the ${name} row in Settings › Use on several devices`)
}
/** 서버 컴퓨터의 앱 버전이 이 기기와 다르면 그 둘 */
export function serverSkew(devices: Device[] | undefined): { name: string; server: string; here: string; gap: string } | null {
  const me = devices?.find((x) => x.this), sv = devices?.find((x) => x.server)
  return me?.version && sv?.version && versionDiffers(sv, me) ? { name: sv.label ?? sv.name, server: versionName(sv), here: versionName(me), gap: versionGap(sv) } : null
}

function DeviceRow({ d, phoneHere, differs, onUpdate, onLogout, onCancel, onRemove, busy }: { d: Device; /** 폰에서 보고 있다 */ phoneHere?: boolean; differs?: boolean; onUpdate?: (() => void) | undefined; onLogout?: (() => void) | undefined; onCancel?: (() => void) | undefined; onRemove?: (() => void) | undefined; busy?: boolean }) {
  const state = d.this ? t('켜짐 · 지금', 'On · now') : d.online ? t(`켜짐 · ${relativeTime(Date.parse(d.seen))}`, `On · ${relativeTime(Date.parse(d.seen))}`) : t(`꺼짐 · ${relativeTime(Date.parse(d.seen))}`, `Off · ${relativeTime(Date.parse(d.seen))}`)
  const name = d.online ? t('켜짐', 'On') : t('꺼짐', 'Off')
  // 언제든 하는 관리는 ⋯ 안에 (디자인 기준 「카드 틀」, 2027-01-01 피드백). 지금 할 일인 「지금 업데이트」만 줄에 버튼으로 남는다
  const menu: MoreItem[] = [
    ...(onLogout ? [{ label: t('로그아웃', 'Sign out'), ui: '기기 로그아웃', onClick: onLogout }] : []),
    // 걸어 둔 로그아웃은 서버를 다시 켜도 남으므로 잘못 건 것을 거둘 수 있게 (11/26). 로그아웃과 같은 자리
    ...(onCancel ? [{ label: t('로그아웃 취소', 'Cancel sign-out'), ui: '기기 로그아웃 취소', disabled: busy, tip: t('그 컴퓨터가 아직 받지 않았으면 로그아웃하지 않습니다', 'If that computer has not received it yet, it will not sign out'), onClick: onCancel }] : []),
    ...(onRemove ? [{ label: t('목록에서 제거', 'Remove from list'), ui: '기기 목록에서 제거', danger: true, divider: !!(onLogout || onCancel), disabled: busy, tip: t('그 컴퓨터의 로그인은 그대로입니다. 그 컴퓨터에서 앱을 다시 켜면 줄이 다시 나타납니다', 'The sign-ins on that computer stay. Its row comes back when the app runs there again'), onClick: onRemove }] : []),
  ]
  return (
    <div className={`setup-row dev-row${d.online ? '' : ' off'}`} data-ui="기기 줄">
      <span className={`g ${d.online ? 'solved' : 'stopped'}`} role="img" aria-label={name} title={name} />
      <div className="setup-main">
        <div className="set-name">{d.label ?? d.name}{d.this && !phoneHere && <small className="setup-sub">{t('이 기기', 'This device')}</small>}{d.server && <small className="setup-sub">{t('서버', 'Server')}</small>}</div>
        <div className="setup-desc dev-meta">
          <span>{state}</span>
          {d.version && <span data-ui="기기 앱 버전" data-tip={d.build ? t(`마지막 업데이트 번호와 시각 (설정 › 업데이트 이력의 번호) · 커밋 ${d.version}`, `Last update number and time (as in Settings › Update history) · commit ${d.version}`) : undefined}>{t(`앱 ${versionName(d)}`, `App ${versionName(d)}`)}</span>}
          {differs && <span className="dev-differs" data-ui="기기 버전 다름" data-tip={d.build?.ahead && !d.build.behind ? t('이 기기보다 새 버전입니다. 이 기기의 앱을 다시 시작해 새 버전으로 맞추세요', 'It is newer than this device. Restart the app here to bring this device up to date') : t('이 기기와 앱 버전이 다릅니다. 그 컴퓨터에서 앱을 다시 시작해 새 버전으로 맞추세요', 'Its app version differs from this device. Restart the app there to bring it up to date')}>{versionGap(d)}</span>}
          {d.waiting && <span data-ui="기기 대화 기다림" data-tip={t('새 버전을 받아 두었고, 일하는 대화가 끝나면 다시 시작합니다. 기다리기 시작한 때부터 20분까지만 기다립니다 (뒤에서 도는 계산은 끝날 때까지)', 'A new version is ready; it restarts once working conversations finish, waiting at most 20 minutes from when the wait began (background runs are waited for until they end)')}>{waitingText(d.waiting)}</span>}
          {d.update && <span data-ui="기기 업데이트 대기">{d.update === 'sent' ? t('업데이트를 전했습니다', 'Update sent') : t('업데이트 대기: 다음 알림 때 전합니다', 'Update pending: sent on its next report')}</span>}
          {d.os && <span>{d.os}</span>}
          {d.logout && <span>{t('로그아웃 대기: 다음 알림 때 합니다', 'Sign-out pending: on its next report')}</span>}
          {d.helper && !d.this && <span data-ui="기기 피드백 돕기" data-tip={t('서버의 자리가 차면 넘치는 피드백을 이 컴퓨터가 맡습니다 (지금 도는 수 / 한 번에 맡는 수)', 'When the server is full, this computer takes the overflow feedback (running now / at most at once)')}>{t(`피드백 돕기 · ${d.helper.busy}/${d.helper.slots}`, `Helps with feedback · ${d.helper.busy}/${d.helper.slots}`)}</span>}
        </div>
        {d.this && !d.server && <HelperPick />}
        {d.accounts.length > 0 && <div className="dev-accts" data-ui="기기 계정">{d.accounts.map((a, i) => <Tag key={i}>{accountName(a)}</Tag>)}</div>}
      </div>
      {(onUpdate || menu.length > 0) && <div className="dev-acts">
        {/* 다른 기기에 보내는 「지금 업데이트」 (11/29): 그 기기의 「지금 다시 시작」과 같은 길이라 묻지 않고, 무엇이 끊기는지는 title에 (updateNowTitle. 긴 글이라 한 줄 툴팁은 화면 밖으로 잘린다) */}
        {onUpdate && <Button data-ui="기기 지금 업데이트" disabled={busy} onClick={onUpdate} title={updateNowTitle(!!d.server)}>{t('지금 업데이트', 'Update now')}</Button>}
        {menu.length > 0 && <MoreMenu ui="기기 메뉴" items={menu} />}
      </div>}
    </div>
  )
}

/**
 * 피드백 돕기 (11/23 사용자 「이 맥에서도 에이전트가 피드백을 처리하게 하고 충돌하지 않게」, 안 A): 서버가 따로 있는 맥에서 켜면
 * 서버의 자리가 찼을 때 넘치는 피드백을 서버가 이 맥에 맡긴다. 맡길지는 서버 한 곳이 정하고 맡음(handoff.yaml)은 그대로라 둘이 같은 항목을 맡지 않는다.
 * 이 맥이 꺼지거나 잠들면 3분 뒤 서버가 맡음을 풀고 다시 맡긴다. 값은 이 맥에만 (서버로 보내지 않는다)
 */
function HelperPick() {
  const client = useQueryClient()
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const settings = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const s = settings.data
  if (!list.data?.app || !s?.place) return null
  const save = (helper: number) => {
    setBusy(true); setError(null)
    api.saveAgentSettings({ helper }).then((v) => client.setQueryData(qk.agentSettings, v)).catch((e: Error) => setError(e.message)).finally(() => setBusy(false))
  }
  const on = s.helper > 0
  return (
    <div className="dev-help" data-ui="피드백 돕기">
      <span id="dev-help-label" data-tip={t(`서버(${s.place.server})의 자리가 차면 넘치는 피드백을 서버가 이 컴퓨터에 맡깁니다. 이 컴퓨터가 꺼지거나 잠들면 3분 뒤 서버가 다시 맡깁니다`, `When the server (${s.place.server}) is full, it hands the overflow feedback to this computer. If this computer turns off or sleeps, the server hands it out again after 3 minutes`)}>{t('피드백 돕기', 'Help with feedback')}</span>
      <button type="button" role="switch" className="switch" aria-labelledby="dev-help-label" aria-checked={on} disabled={busy} onClick={() => save(on ? 0 : 1)} />
      {on && <Select className="set-select" value={s.helper} disabled={busy} aria-label={t('한 번에 맡는 수', 'At most at once')} onChange={(e) => save(Number(e.target.value))}>
        {[1, 2, 3].map((n) => <option key={n} value={n}>{t(`한 번에 ${n}개`, `${n} at once`)}</option>)}
      </Select>}
      {error && <span className="error-text">{error}</span>}
    </div>
  )
}
