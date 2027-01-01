// 설정 › 서버 (11/20 사용자 "클로드 기기관리처럼"): 이 앱을 쓰는 컴퓨터 목록.
// 1단계: 다른 컴퓨터는 개인 저장소에 올린 마지막 값. 2단계 ("맥스튜디오를 서버로"): 서버로 정한 컴퓨터에 다른 컴퓨터가 1분마다 알리고(실시간), 서버가 기기마다 로그아웃을 건다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as A from '@rw/core/contract/app'
import * as C from '@rw/core/contract/devices'
import { SHARED_CONTRACT, contractOf } from '@rw/core/contract/sharedVersion'
import { knownOnly, parseBody, replies } from '../contract.js'
import { machineName } from '../backup.js'
import { deviceAdded, deviceSigning, logoutDevice, runDeviceJob, otherDevices, removeDeviceAccountNow, removeDeviceAccounts, setDeviceAccounts, setDeviceLogout, thisDevice, type DeviceRecord } from '../devices.js'
import { readRemoved, removable, setRemoved, withoutRemoved } from '../removedDevices.js'
import { BEAT_MS, FAST_BEAT_MS, DEVICE_KEY_HEADER, beatFromOther, deviceKeyOk, hubOf, markJob, markLogout, markRemove, markUpdate, mergeDevices, readServerConfig, replyFromServer, writeServerConfig, type ServerConfig } from '../deviceServer.js'
import { deviceBuild } from '../deviceBuild.js'
import { freshFetch } from '../freshFetch.js'
import { t } from '../i18n.js'
import type { PhoneStatus } from '@rw/core/contract/phone'
import type { Phone } from '../phone.js'
import { errorLog, repeat } from '../scheduler.js'
import { contractHeader } from '../sharedContract.js'
import { WorkbenchError } from '../workbench.js'
import { innerCall, waitingNow as restartWaiting } from './appVersion.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'


export interface DeviceDeps {
  phone: Phone
  seePhone: (s: PhoneStatus) => void
  runBackup: (() => Promise<unknown>) | null
  /** 「지금 업데이트」를 받았을 때 하는 일 (시험에서 바꾼다. 기본: 새 버전을 받아 대화를 기다리지 않고 다시 시작) */
  updateNow?: () => Promise<void>
}

/** 예제 모드: 실제 컴퓨터 · 계정 대신 지어낸 기기 셋 (그림 · CI 산출물에 남지 않게) */
function sampleDevices(now: Date): C.Device[] {
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString()
  const gh = { kind: 'github' as const, name: 'researcher' }
  return [
    { name: 'studio', label: 'Mac Studio', this: true, online: true, seen: ago(0), version: '1a19a27', contract: SHARED_CONTRACT, build: { pr: 622, at: '2026-11-21T07:58:00+09:00', behind: 0, ahead: 0 }, os: 'macOS 26.1', accounts: [gh, { kind: 'claude', plan: 'Max' }, { kind: 'claude', name: '답변용', id: 'answer', plan: 'Pro' }, { kind: 'codex', plan: 'Plus' }, { kind: 'google' }] },
    // 새 버전을 받아 두고 일하는 대화 둘을 기다리는 맥북: 「대화 2개를 기다리는 중」과 「지금 업데이트」가 보인다 (11/29)
    { name: 'laptop', label: 'MacBook Pro', this: false, online: true, live: true, seen: ago(1), version: 'b7e04c2', contract: SHARED_CONTRACT, waiting: { chats: 2, since: ago(12) }, build: { pr: 619, at: '2026-11-21T07:20:00+09:00', behind: 3, ahead: 0 }, os: 'macOS 26.1', login: 'researcher', accounts: [gh, { kind: 'claude', plan: 'Pro', limits: { five: { used: 18 }, week: { used: 47 }, at: ago(5) } }, { kind: 'claude', name: '연구실', id: 'lab', plan: 'Pro', limits: { five: { used: 41 }, at: ago(5) } }, { kind: 'codex', name: '연구실', id: 'lab2', off: true }], helper: { slots: 1, busy: 1 } },
    { name: 'mini', label: 'Mac mini', this: false, online: false, seen: ago(60 * 19), version: 'dc65a0e', build: { pr: 610, at: '2026-11-21T06:45:00+09:00', behind: 12, ahead: 0 }, os: 'macOS 15.6', accounts: [gh, { kind: 'claude', plan: 'Max' }, { kind: 'codex', plan: 'Plus' }] },
  ]
}

const portOf = (req: FastifyRequest) => req.socket.localPort ?? Number(process.env.RW_PORT ?? 5174)

export function registerDevices(app: FastifyInstance, ctx: RouteContext, deps: DeviceDeps): void {
  const { opts, registry, account } = ctx
  setDeviceAccounts('github', () => (account.account ? [{ kind: 'github', name: account.account.login }] : []))
  if (!opts.sandbox) setDeviceLogout('github', () => account.account && account.logout())
  const hub = hubOf(ctx)

  // 예제 모드: 맥 스튜디오가 서버인 모습. 로그아웃은 눌러 볼 수 있게 메모리에서만
  let sampleServer: string | null = 'studio'
  const samplePending = new Set<string>()
  const sampleGone = new Set<string>()
  const sampleUpdating = new Set<string>()
  const sampleRemoving = new Map<string, C.DeviceAccountRef[]>()
  /** 예제 모드의 계정 일 (12/2): 기기마다 더한 계정 · 계정마다 로그인 상태 (그림에 「이 주소로 로그인」이 보이게 바로 적는다) */
  const sampleAdded = new Map<string, C.DeviceAccount[]>()
  const sampleSign = new Map<string, Partial<C.DeviceAccount>>()
  const sampleJob = (name: string, job: C.DeviceAccountJob) => {
    const signing = job.kind === 'codex' ? { url: 'https://auth.openai.com/codex/device', userCode: 'ABCD-1234' } : { url: 'https://claude.ai/oauth/authorize?code=true&client_id=example' }
    if (job.op === 'add') { const id = `new${(sampleAdded.get(name)?.length ?? 0) + 1}`; sampleAdded.set(name, [...(sampleAdded.get(name) ?? []), { kind: job.kind, name: job.name, id, off: true }]); sampleSign.set(`${name}:${id}`, { signing }) }
    else if (job.op === 'login') sampleSign.set(`${name}:${job.id}`, { off: true, signing })
    else sampleSign.set(`${name}:${job.id}`, { off: undefined, signing: undefined })
  }
  const sampleAccounts = (d: C.Device): C.DeviceAccount[] => [...d.accounts, ...(sampleAdded.get(d.name) ?? [])].map((a) => {
    const o = a.id ? sampleSign.get(`${d.name}:${a.id}`) : undefined
    if (!o) return a
    const { off: _o, signing: _s, ...rest } = { ...a, ...o }
    return { ...rest, ...((o.off ?? a.off) && 'off' in o ? o.off && { off: true as const } : a.off && { off: true as const }), ...(o.signing && { signing: o.signing }) }
  })

  const dirs = () => [opts.backup?.dir, opts.personalDir]
  const config = (): ServerConfig | null => readServerConfig(dirs())
  /** 이 컴퓨터가 서버에 마지막으로 알린 결과 */
  let reach: { at: string; devices: C.Device[]; error?: string } | null = null

  const view = async (): Promise<C.Devices> => {
    const now = new Date()
    if (opts.sandbox) {
      const devices = sampleDevices(now).filter((d) => !sampleGone.has(d.name)).map((d) => ({ ...d, accounts: sampleAccounts(d), ...(d.name === sampleServer && { server: true }), ...(samplePending.has(d.name) && { logout: true }), ...(sampleUpdating.has(d.name) && { update: 'pending' as const }), ...(sampleRemoving.has(d.name) && { removing: sampleRemoving.get(d.name) }) }))
      const label = devices.find((d) => d.name === sampleServer)?.label
      return { shared: true, devices, server: sampleServer ? { machine: sampleServer, ...(label && { label }), this: sampleServer === 'studio' } : null }
    }
    const me = machineName()
    const shared = !!opts.backup && !!(opts.backup.remote || registry.personalRepo)
    const repo = opts.backup ? otherDevices(opts.backup.dir, me, now) : []
    const cfg = config()
    const amServer = cfg?.machine === me
    const seen = amServer ? hub.live(now.getTime()) : (reach?.devices ?? [])
    const waiting = waitingNow()
    const devices = mergeDevices({ ...deviceForBackup(ctx), this: true, online: true, contract: SHARED_CONTRACT, ...(waiting && { waiting }) }, seen, repo, cfg?.machine ?? null, (n) => amServer && hub.pending(n), (n) => (amServer ? hub.removing(n) : []), (n) => (amServer ? hub.jobCount(n) : 0))
    const server: C.DeviceServer | null = cfg
      ? { machine: cfg.machine, ...(cfg.label && { label: cfg.label }), this: amServer, ...(!amServer && reach && (reach.error ? { error: reach.error } : { reached: reach.at })) }
      : null
    return { shared, devices: await withBuilds(withoutRemoved(devices)), server }
  }
  /** 버전(커밋)을 업데이트 번호 · 시각 · 앞뒤 수로 (앱 저장소가 있을 때) */
  const withBuilds = async (devices: C.Device[]): Promise<C.Device[]> => {
    const repo = opts.appRepo
    if (!repo) return devices
    return Promise.all(devices.map(async (d) => { const b = d.version ? await deviceBuild(repo.root, d.version, repo.running) : null; return b ? { ...d, build: b } : d }))
  }

  app.get('/api/devices', replies(C.Devices), async (): Promise<C.Devices> => view())
  ctx.devicesNow = view

  // ── 버전 맞추기 (11/29 0½단계): 기다리는 중 알리기와 「지금 업데이트」 ──
  const inner = (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => innerCall(app, ctx, method, url, payload)
  /** 이 컴퓨터가 새 버전을 받아 두고 에이전트 대화를 기다리는 중이면 그 대화 수와 언제부터 (기기 줄 「대화 M개를 기다리는 중」) */
  const waitingNow = () => restartWaiting(ctx)
  /**
   * 「지금 업데이트」를 받았다: 새 버전을 받아 빌드하고(POST /api/app/update), 다시 시작이 남았으면 기다리지 않고 다시 시작한다
   * (POST /api/app/restart { force: true }: 설정 › 앱 기본정보의 「지금 다시 시작」과 같은 길).
   * 일하는 대화도 처리 중인 요청도 기다리지 않는다: 돌던 차례는 다시 켜진 뒤 같은 세션으로 이어 가고,
   * 허락 · 계획 카드는 남아 답하면 이어 간다 (agentAskRestore.ts). 뒤에서 돌던 계산은 끊긴다.
   * 새 버전이 없으면 아무 일도 없다 (화면만 바뀐 버전은 다시 시작 없이 바꿔 끼운다)
   */
  const updateNow = deps.updateNow ?? (async () => {
    if (!opts.appRepo) return
    const up = await inner('POST', '/api/app/update')
    const r = up.statusCode === 200 ? A.AppUpdateResult.safeParse(up.json()) : null
    if (r?.success && (r.data.restarting || r.data.swapped)) return
    await inner('POST', '/api/app/restart', { force: true })
  })
  const updateLog = errorLog('지금 업데이트')
  const serverLog = errorLog('서버로 정한 것 올리기')
  const runUpdate = () => void updateNow().then(() => updateLog.ok(), (e) => updateLog.fail(e))

  /** 다른 기기에 「지금 업데이트」: 서버에 걸어 두고 그 컴퓨터가 다음에 알릴 때(켜져 있으면 1분 안) 한 번 받는다. 서버 컴퓨터가 대상이면 서버가 바로 한다 */
  app.post<{ Params: { name: string } }>('/api/devices/:name/update', replies(C.Devices), async (req): Promise<C.Devices> => {
    const name = req.params.name
    if (opts.sandbox) { if (name !== 'studio') sampleUpdating.add(name); return view() }
    const me = machineName()
    if (name === me) throw new WorkbenchError(400, t('이 컴퓨터는 설정 › 앱 기본정보에서 업데이트합니다', 'Update this computer under Settings › About this app'))
    const cfg = config()
    if (!cfg) throw new WorkbenchError(409, t('서버로 정한 컴퓨터가 없습니다. 먼저 한 컴퓨터를 서버로 정해 주세요', 'No computer is set as the server yet'))
    if (cfg.machine === me) hub.requestUpdate(name)
    else {
      await callServer(cfg, '/api/devices/remote-update', { name }, t('서버 컴퓨터의 앱이 옛 버전이라 「지금 업데이트」를 전하지 못했습니다. 서버 컴퓨터에서 직접 업데이트해 주세요', 'The app on the server computer is too old to pass on "Update now". Update it on the server computer itself'))
      // 서버 자신이 대상이면 서버가 바로 한다 (알림을 기다리지 않는다)
      if (reach) reach = { ...reach, devices: markUpdate(reach.devices, name, name === cfg.machine ? 'sent' : 'pending') }
    }
    return view()
  })

  /** 이 컴퓨터를 서버로: Tailscale 주소를 켜고, 주소와 새 열쇠를 개인 저장소에 적어 올린다 */
  app.post('/api/devices/server', replies(C.Devices), async (req): Promise<C.Devices> => {
    if (opts.sandbox) { sampleServer = 'studio'; return view() }
    if (!opts.backup) throw new WorkbenchError(400, t('개인 저장소와 맞추기를 먼저 켜 주세요 (설정 › 동기화)', 'Turn on sync with your personal repository first (Settings › Sync)'))
    const st = await deps.phone.on(portOf(req))
    deps.seePhone(st)
    if (!st.url) throw new WorkbenchError(409, !st.running
      ? t('Tailscale을 켜고 로그인한 뒤 다시 눌러 주세요', 'Start Tailscale and sign in, then try again')
      : st.enableUrl
        // 처음 한 번은 tailnet 관리 화면에서 HTTPS를 허락해야 serve가 켜진다. 그 주소를 화면에 넘겨 링크로 보인다
        ? t(`Tailscale에서 HTTPS를 처음 한 번 허락해야 합니다. 허락한 뒤 다시 눌러 주세요: ${st.enableUrl}`, `Allow HTTPS in Tailscale once, then try again: ${st.enableUrl}`)
        : t(`Tailscale 주소를 켜지 못했습니다${st.error ? `: ${st.error}` : ''}`, `Could not turn on the Tailscale address${st.error ? `: ${st.error}` : ''}`))
    const me = thisDevice(machineName(), undefined)
    writeServerConfig(opts.backup.dir, { machine: me.name, ...(me.label && { label: me.label }), url: st.url })
    hub.beat({ ...deviceForBackup(ctx) })
    // 올리지 못하면 다른 컴퓨터가 이 서버를 모른다. 맞추기 안의 실패는 routes/backup.ts가, 시작하지 못한 것은 여기서 앱 이력에 적는다
    void deps.runBackup?.().then(() => serverLog.ok(), (e: unknown) => serverLog.fail(e))
    return view()
  })

  /** 기기 로그아웃: 이 컴퓨터면 바로, 다른 컴퓨터면 서버에 걸어 두고 그 컴퓨터가 다음에 알릴 때 받는다 */
  app.post<{ Params: { name: string } }>('/api/devices/:name/logout', replies(C.Devices), async (req): Promise<C.Devices> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('기기의 로그아웃은 사용자가 설정 화면에서만 합니다', 'Only you can sign a device out, in Settings'))
    const name = req.params.name
    if (opts.sandbox) { if (name !== 'studio') samplePending.add(name); return view() }
    const me = machineName()
    if (name === me) { await logoutDevice(); return view() }
    const cfg = config()
    if (!cfg) throw new WorkbenchError(409, t('서버로 정한 컴퓨터가 없습니다. 먼저 한 컴퓨터를 서버로 정해 주세요', 'No computer is set as the server yet'))
    if (cfg.machine === me) hub.requestLogout(name)
    else { await callServer(cfg, '/api/devices/remote-logout', { name }); if (reach) reach = { ...reach, devices: markLogout(reach.devices, name, true) } }
    return view()
  })
  /**
   * 다른 기기의 계정 하나 빼기 (12/2 「다른 기기 계정 빼기」): 이 컴퓨터면 바로, 다른 컴퓨터면 서버에 걸어 두고 그 컴퓨터가 다음에 알릴 때 받아 뺀다 (로그아웃과 같은 길).
   * 앱으로 더한 Claude · Codex 계정만 (기기 기본 로그인은 그 기기의 터미널에서). 에이전트는 부르지 못한다
   */
  app.delete<{ Params: { name: string; kind: string; id: string } }>('/api/devices/:name/accounts/:kind/:id', replies(C.Devices), async (req): Promise<C.Devices> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('다른 기기의 계정은 사용자가 설정 화면에서 뺍니다. 에이전트 도구로는 빼지 못합니다', 'Accounts on other devices are removed by the user in Settings. An agent tool cannot remove them'))
    const got = C.DeviceAccountRef.safeParse({ kind: req.params.kind, id: req.params.id })
    if (!got.success) throw new WorkbenchError(400, t('뺄 수 있는 계정은 앱으로 더한 Claude · Codex 계정입니다', 'Only Claude and Codex accounts added in the app can be removed'))
    const ref = got.data, name = req.params.name
    if (opts.sandbox) { if (name !== 'studio') sampleRemoving.set(name, [...(sampleRemoving.get(name) ?? []).filter((r) => !(r.kind === ref.kind && r.id === ref.id)), ref]); return view() }
    const me = machineName()
    if (name === me) { removeNow(ref); return view() }
    const cfg = config()
    if (!cfg) throw new WorkbenchError(409, t('서버로 정한 컴퓨터가 없습니다. 먼저 한 컴퓨터를 서버로 정해 주세요', 'No computer is set as the server yet'))
    if (cfg.machine === me) hub.requestRemove(name, ref)
    else {
      await callServer(cfg, '/api/devices/remote-remove', { name, ...ref }, t('서버 컴퓨터의 앱이 옛 버전이라 계정 빼기를 전하지 못했습니다. 서버 컴퓨터의 앱을 업데이트한 뒤 다시 눌러 주세요', 'The app on the server computer is too old to pass this on. Update the app there, then try again'))
      if (reach) reach = { ...reach, devices: markRemove(reach.devices, name, ref) }
    }
    return view()
  })
  /** 걸어 둔 로그아웃 취소 (11/26): 그 컴퓨터가 아직 받지 않았으면 없던 일이 된다. 걸려 있지 않아도 오류가 아니다 (두 창에서 함께 누름) */
  app.delete<{ Params: { name: string } }>('/api/devices/:name/logout', replies(C.Devices), async (req): Promise<C.Devices> => {
    const name = req.params.name
    if (opts.sandbox) { samplePending.delete(name); return view() }
    const cfg = config()
    if (!cfg) throw new WorkbenchError(409, t('서버로 정한 컴퓨터가 없습니다. 먼저 한 컴퓨터를 서버로 정해 주세요', 'No computer is set as the server yet'))
    if (cfg.machine === machineName()) hub.cancelLogout(name)
    else { await callServer(cfg, '/api/devices/remote-logout-cancel', { name }, t('서버 컴퓨터의 앱이 옛 버전이라 취소하지 못했습니다. 서버 컴퓨터의 앱을 업데이트한 뒤 다시 눌러 주세요', 'The app on the server computer is too old to cancel this. Update the app there, then try again')); if (reach) reach = { ...reach, devices: markLogout(reach.devices, name, false) } }
    return view()
  })

  /**
   * 꺼진 기기를 목록에서 제거 (2027-01-01): 표시만 적고 그 기기의 로그인 · 파일은 그대로다. 표시는 기기 정보에 실려 다른 컴퓨터에도 간다.
   * 그 기기의 시계가 앞서 있어도 숨도록 마지막으로 본 때보다 앞선 시각은 적지 않는다
   */
  app.delete<{ Params: { name: string } }>('/api/devices/:name', replies(C.Devices), async (req): Promise<C.Devices> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('기기는 사용자가 설정 화면에서만 목록에서 제거합니다', 'Only you can remove a device from the list, in Settings'))
    const d = (await view()).devices.find((x) => x.name === req.params.name)
    if (!d) throw new WorkbenchError(404, t('목록에 그 기기가 없습니다', 'That device is not in the list'))
    if (!removable(d)) throw new WorkbenchError(409, t('꺼진 다른 기기만 목록에서 제거할 수 있습니다', 'Only another device that is off can be removed from the list'))
    if (opts.sandbox) sampleGone.add(d.name)
    else setRemoved(opts.configDir, d.name, new Date(Math.max(Date.now(), Date.parse(d.seen) || 0)).toISOString())
    return view()
  })
  /** 제거 되돌리기: 이 컴퓨터가 적은 표시를 지운다 */
  app.post<{ Params: { name: string } }>('/api/devices/:name/restore', replies(C.Devices), async (req): Promise<C.Devices> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('기기는 사용자가 설정 화면에서만 되돌립니다', 'Only you can restore a device, in Settings'))
    if (opts.sandbox) sampleGone.delete(req.params.name)
    else setRemoved(opts.configDir, req.params.name, null)
    return view()
  })

  /** 화면이 계정 일을 걸어 둔 뒤 10분 동안: 서버가 아닌 맥은 서버에 더 자주 알려, 다른 기기의 로그인 주소를 빨리 받아 온다 */
  let watchUntil = 0
  /** 받은 계정 일이 실패한 까닭: 10분 동안 알림에 싣는다 */
  let jobFail: { msg: string; at: number } | null = null
  /** 이 컴퓨터에서 바로 (화면 · 서버 자신이 대상): 실패는 409로 알린다 (404면 요청한 맥이 「서버 앱이 옛 버전」으로 읽는다, 검토) */
  const runHere = (job: C.DeviceAccountJob) => {
    try { runDeviceJob(job) } catch (e) { throw new WorkbenchError(409, e instanceof Error ? e.message : String(e)) }
  }
  const runJobs = (jobs: C.DeviceAccountJob[]) => {
    for (const j of jobs) {
      try { runDeviceJob(j); jobFail = null } catch (e) { jobFail = { msg: (e instanceof Error ? e.message : String(e)).slice(0, 300), at: Date.now() } }
    }
  }

  /**
   * 다른 기기에 계정 일 (12/2 「다른 기기에 로그인하기」): 더하고 로그인 시작 · 다시 로그인 · 브라우저가 준 코드 넘기기.
   * 이 컴퓨터면 바로, 다른 컴퓨터면 서버에 걸어 두고 그 컴퓨터가 다음에 알릴 때 받는다 (서버 컴퓨터가 대상이면 서버가 바로). 에이전트는 부르지 못한다
   */
  app.post<{ Params: { name: string } }>('/api/devices/:name/account-jobs', replies(C.Devices), async (req): Promise<C.Devices> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('다른 기기의 계정 로그인은 사용자가 설정 화면에서 합니다. 에이전트 도구로는 하지 못합니다', 'Signing in accounts on other devices is done by the user in Settings. An agent tool cannot do it'))
    const job = parseBody(C.DeviceAccountJob, req.body)
    const name = req.params.name
    if (opts.sandbox) { sampleJob(name, job); return view() }
    const me = machineName()
    if (name === me) { runHere(job); return view() }
    const cfg = config()
    if (!cfg) throw new WorkbenchError(409, t('서버로 정한 컴퓨터가 없습니다. 먼저 한 컴퓨터를 서버로 정해 주세요', 'No computer is set as the server yet'))
    if (cfg.machine === me) hub.queueJob(name, job)
    else {
      await callServer(cfg, '/api/devices/remote-account', { name, job }, t('서버 컴퓨터의 앱이 옛 버전이라 전하지 못했습니다. 서버 컴퓨터의 앱을 업데이트한 뒤 다시 눌러 주세요', 'The app on the server computer is too old to pass this on. Update the app there, then try again'))
      if (name !== cfg.machine && reach) reach = { ...reach, devices: markJob(reach.devices, name) }
      watch()
    }
    return view()
  })

  /** 이 컴퓨터의 계정을 바로 뺀다: 실패는 그대로 알리고 (성공으로 보이지 않게, 12/2 검토), 없는 계정은 404 */
  const removeNow = (ref: C.DeviceAccountRef) => {
    if (!removeDeviceAccountNow(ref)) throw new WorkbenchError(404, t('그 기기에 그 계정이 없습니다. 이미 빠졌을 수 있습니다', 'That account is not on that device. It may already be removed'))
  }

  // ── 서버 쪽: 다른 컴퓨터가 열쇠를 붙여 부르는 곳 ──
  const checkKey = (req: FastifyRequest): void => {
    const cfg = config()
    if (!cfg || cfg.machine !== machineName()) throw new WorkbenchError(409, t('이 컴퓨터는 서버가 아닙니다', 'This computer is not the server'))
    // 열쇠 비교는 대화 넘기기(appKey.ts)와 같은 곳에서: 걸린 시간으로 열쇠가 새지 않게
    if (!deviceKeyOk(req.headers, dirs(), machineName())) throw new WorkbenchError(401, t('열쇠가 맞지 않습니다', 'Wrong key'))
  }
  app.post('/api/devices/beat', replies(C.DeviceBeatReply), async (req): Promise<C.DeviceBeatReply> => {
    checkKey(req)
    const rec = parseBody(C.DeviceBeat, beatFromOther(req.body))
    const { logout, feedback, drop, update, remove, jobs } = hub.beat(rec)
    const waiting = waitingNow()
    const me = { ...deviceForBackup(ctx), this: false, online: true, live: true, server: true, contract: SHARED_CONTRACT, ...(waiting && { waiting }) }
    // 서버 자신은 맨 앞의 지금 값 하나만: 「이 기기를 서버로」 때 한 번 넣은 낡은 줄이 뒤에 또 실리면 받는 쪽이 그것으로 덮어 서버가 꺼진 것으로 보인다
    return { devices: [me, ...hub.live().filter((d) => d.name !== rec.name && d.name !== me.name)], logout, ...(feedback.length && { feedback }), ...(drop.length && { drop }), ...(update && { update }), ...(remove.length && { remove }), ...(jobs.length && { jobs }), contract: SHARED_CONTRACT }
  })
  // 「지금 업데이트」도 따로 둔다 (로그아웃 취소와 같은 까닭). 서버 자신이 대상이면 답을 보낸 뒤 바로 한다
  app.post('/api/devices/remote-update', replies(C.DeviceOk), async (req): Promise<C.DeviceOk> => {
    checkKey(req)
    const { name } = parseBody(C.DeviceLogoutBody, knownOnly(C.DeviceLogoutBody, req.body))
    if (name === machineName()) setTimeout(runUpdate, 500).unref()
    else hub.requestUpdate(name)
    return { ok: true }
  })
  app.post('/api/devices/remote-logout', replies(C.DeviceOk), async (req): Promise<C.DeviceOk> => {
    checkKey(req)
    const { name } = parseBody(C.DeviceLogoutBody, knownOnly(C.DeviceLogoutBody, req.body))
    if (name === machineName()) await logoutDevice()
    else hub.requestLogout(name)
    return { ok: true }
  })
  // 계정 빼기 (12/2): 서버 자신이 대상이면 바로 뺀다
  // 계정 일 (12/2): 서버 자신이 대상이면 바로 한다
  app.post('/api/devices/remote-account', replies(C.DeviceOk), async (req): Promise<C.DeviceOk> => {
    checkKey(req)
    const { name, job } = parseBody(C.DeviceJobBody, knownOnly(C.DeviceJobBody, req.body))
    if (name === machineName()) runHere(job)
    else hub.queueJob(name, job)
    return { ok: true }
  })
  app.post('/api/devices/remote-remove', replies(C.DeviceOk), async (req): Promise<C.DeviceOk> => {
    checkKey(req)
    const { name, ...ref } = parseBody(C.DeviceRemoveBody, knownOnly(C.DeviceRemoveBody, req.body))
    if (name === machineName()) removeNow(ref)
    else hub.requestRemove(name, ref)
    return { ok: true }
  })
  // 취소는 따로 둔다: 같은 주소에 칸을 더하면 옛 버전의 서버가 그 칸을 버리고 로그아웃을 건다
  app.post('/api/devices/remote-logout-cancel', replies(C.DeviceOk), async (req): Promise<C.DeviceOk> => {
    checkKey(req)
    const { name } = parseBody(C.DeviceLogoutBody, knownOnly(C.DeviceLogoutBody, req.body))
    hub.cancelLogout(name)
    return { ok: true }
  })

  // ── 다른 컴퓨터 쪽: 1분마다 서버에 알린다 ──
  /** old = 서버의 앱이 옛 버전이라 그 주소가 없을 때(404) 보일 말 */
  async function callServer(cfg: ServerConfig, p: string, body: unknown, old?: string): Promise<unknown> {
    const r = await (opts.chatPlace?.fetch ?? freshFetch)(`${cfg.url}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', [DEVICE_KEY_HEADER]: cfg.secret, ...contractHeader() }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
    const j: unknown = await r.json().catch(() => null)
    if (!r.ok) {
      if (r.status === 404 && old) throw new WorkbenchError(502, old)
      const msg = j && typeof j === 'object' && 'error' in j && typeof j.error === 'string' ? j.error : `HTTP ${r.status}`
      throw new WorkbenchError(502, t(`서버에 닿지 못했습니다: ${msg}`, `Could not reach the server: ${msg}`))
    }
    return j
  }
  const log = errorLog('기기 알리기')
  if (!opts.sandbox) {
    repeat(app, {
      first: 10_000,
      // 이 컴퓨터에서 로그인 중이면 5초마다 (12/2 「다른 기기에 로그인하기」: 한 단계가 1분씩 걸리지 않게). 화면이 일을 건 맥은 watch가 따로 5초마다 부른다
      every: () => { const c = config(); return c && c.machine !== machineName() ? (deviceSigning() ? FAST_BEAT_MS : BEAT_MS) : null },
      run: () => beatOnce(),
    })
  }
  /** 서버에 한 번 알린다. 겹쳐 돌지 않는다 (정기 알림과 화면이 일을 건 뒤의 빠른 알림이 함께 부른다) */
  let beating: Promise<void> | null = null
  function beatOnce(): Promise<void> {
    return (beating ??= beatBody().finally(() => { beating = null }))
  }
  /** 화면이 다른 기기에 계정 일을 건 뒤: 바로 한 번, 그 뒤 10분 동안 5초마다 알려 그 기기의 로그인 주소를 빨리 받아 온다 (검토: 걸린 60초 타이머를 기다리지 않게) */
  let watchTimer: NodeJS.Timeout | null = null
  function watch(): void {
    watchUntil = Date.now() + 10 * 60_000
    void beatOnce()
    if (watchTimer) return
    watchTimer = setInterval(() => {
      if (Date.now() > watchUntil) { if (watchTimer) clearInterval(watchTimer); watchTimer = null; return }
      void beatOnce()
    }, FAST_BEAT_MS)
    watchTimer.unref()
  }
  app.addHook('onClose', async () => { if (watchTimer) clearInterval(watchTimer) })
  async function beatBody(): Promise<void> {
        const cfg = config()
        if (opts.sandbox || !cfg || cfg.machine === machineName()) return
        try {
          // 피드백 돕기 (11/23 안 A): 켜 두었으면 자리 · 도는 수를 함께 알리고, 서버가 맡긴 피드백을 답으로 받아 이 맥에서 시작한다
          const helper = ctx.feedbackHelp?.info()
          const waiting = waitingNow()
          const added = deviceAdded()
          if (jobFail && Date.now() - jobFail.at > 10 * 60_000) jobFail = null
          const jobError = jobFail?.msg
          const res = replyFromServer(await callServer(cfg, '/api/devices/beat', { ...deviceForBackup(ctx), ...(helper && { helper }), contract: SHARED_CONTRACT, ...(waiting && { waiting }), ...(added && { added }), ...(jobError && { jobError }) }))
          reach = { at: new Date().toISOString(), devices: res.devices }
          // 서버의 계약 번호 (없으면 번호가 생기기 전의 앱 = 1): 다르면 이 컴퓨터는 서버의 상태를 읽기만 한다 (routes/chatPlace.ts)
          ctx.serverContract = contractOf(res.contract)
          log.ok()
          if (res.drop?.length) ctx.feedbackHelp?.drop(res.drop)
          if (res.feedback?.length) void ctx.feedbackHelp?.start(res.feedback).catch((e) => log.fail(e))
          if (res.logout) await logoutDevice()
          // 다른 기기에서 뺀 이 컴퓨터의 계정 (12/2): 뺀 뒤의 다음 알림에 그 계정이 없으면 서버가 표시를 지운다
          if (res.remove?.length) removeDeviceAccounts(res.remove)
          // 다른 기기 화면에서 건 계정 일 (12/2): 더하기 · 로그인 · 코드. 로그인 주소는 다음 알림(5초 뒤)에 실린다
          if (res.jobs?.length) runJobs(res.jobs)
          // 서버에서 누른 「지금 업데이트」: 이 알림을 다 처리한 뒤에 (다시 시작하면 여기서 끊긴다)
          if (res.update) runUpdate()
        } catch (e) {
          reach = { at: new Date().toISOString(), devices: [], error: e instanceof Error ? e.message : String(e) }
          log.fail(e)
        }
  }
}

/** 맞추기 · 서버에 알릴 이 컴퓨터의 기기 정보 */
export const deviceForBackup = (ctx: RouteContext): DeviceRecord => {
  const removed = readRemoved(ctx.opts.configDir)
  return { ...thisDevice(machineName(), ctx.opts.appRepo?.running.slice(0, 7) ?? ctx.opts.appVersion), ...(removed.length && { removed }) }
}
