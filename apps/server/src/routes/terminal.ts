// 터미널 (오른쪽 사이드바 › 터미널, terminal.ts): 이 컴퓨터의 화면에서만 셸을 연다. 폰 · 다른 기기에서 온 요청은 막는다
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { envOf, readsTerminal } from '@rw/core'
import * as C from '@rw/core/contract/terminal'
import type { IPty } from '@lydell/node-pty'
import { machineName } from '../backup.js'
import { CloudWatch } from '../cloudWatch.js'
import { parseBody, replies } from '../contract.js'
import { readServerConfig } from '../deviceServer.js'
import { sameComputer } from '../hostGuard.js'
import { t } from '../i18n.js'
import { maskSecrets } from '../mcpCentralRead.js'
import { tailnetHost } from '../phone.js'
import { fromDevice } from '../serverRelay.js'
import { FarTerminals } from '../terminalFar.js'
import { folderFor, foreground, loadPty, messageOf, openShell, openSsh, sshHost, startDir, TermBack, TermLog, type SshTarget } from '../terminal.js'
import { RunWatch, shellWaits, type RunFor } from '../terminalRun.js'
import { WorkbenchError } from '../workbench.js'
import { startRoot } from '../workFolder.js'
import type { RouteContext } from './context.js'

/** 한꺼번에 살려 두는 셸 수 */
const MAX_SHELLS = 8

// 연결(socket)이 없는 요청(테스트의 injectWS)은 어디서 왔는지 모르니 막는다
const fromHere = (req: FastifyRequest) => sameComputer({ headers: req.headers, remoteAddress: req.socket?.remoteAddress })
const remoteReason = () => t('터미널은 이 컴퓨터에서 연 화면에서만 씁니다', 'The terminal works only in a window opened on this computer')

/** 출력이 이만큼 없는 명령은 도는 일로 세지 않는다: 켜 둔 채 잊은 편집기나 서버가 새 버전을 끝없이 막지 않게 */
export const QUIET_COMMAND_MS = 12 * 60 * 60_000

/** 살아 있는 셸 하나. 화면(웹소켓)은 여럿이 이을 수 있고, 하나도 없어도 셸은 남는다 */
type Kept = { id: string; rid?: string; /** ssh로 들어간 다른 기기의 이름 */ device?: string; cwd: string; shell: string; started: string; /** 마지막으로 출력이 나온 때 */ heard: number; proc: IPty; log: TermLog; back: TermBack; /** 앱이 넣은 명령으로 클라우드 대화가 열리는지 (다른 기기의 셸에는 없다) */ cloud?: CloudWatch; /** 대화가 넣은 명령이 끝나는지 */ run?: RunWatch; screens: Set<(m: C.TerminalOutput) => void> }

/** 에이전트가 읽을 출력과 사용자가 그 터미널을 마지막에 쓴(열거나 친) 때, ssh로 들어간 기기의 이름 */
type Seen = { log: TermLog; used: number; device?: string }
/** 에이전트에게 알리는 터미널의 자리: 다른 컴퓨터 · ssh로 들어간 기기. 둘 다 아니면 없다 */
const placeOf = (machine?: string, device?: string) => [machine, device && `${device} (ssh)`].filter(Boolean).join(' · ') || undefined
/** 끝에서 n줄을 가려서. at = 쉰 시간(idle)을 재는 때 */
function read(s: Seen, n: number, at = Date.now()): { lines: string[]; masked: number; idle: number } {
  const raw = s.log.tail(n), lines = raw.map(maskSecrets)
  return { lines, masked: lines.filter((l, i) => l !== raw[i]).length, idle: Math.max(0, at - s.used) }
}

/** 명령이 도는 셸의 수. ssh로 들어간 셸은 그 기기에서 명령이 도는지 알 수 없어 세지 않는다 */
export const busyShells = (shells: Iterable<{ device?: string; heard: number; shell: string; proc: { process: string } }>, now = Date.now()): number =>
  [...shells].filter((s) => !s.device && now - s.heard < QUIET_COMMAND_MS && foreground(s.proc.process, s.shell).busy).length

/**
 * 셸은 화면이 아니라 앱 서버가 가진다 (12/27 피드백 「돌렸던 터미널을 앱 내에서 못 찾겠어」): 다른 화면으로 가거나 새로 고쳐 웹소켓이 끊겨도 셸을 끄지 않는다.
 * 다시 열면 그 프로젝트의 마지막 셸에 이어지고, 다른 것은 목록에서 고른다. 셸은 exit · 목록의 끝내기 · 앱 서버가 꺼질 때만 끝난다
 */
export function registerTerminal(app: FastifyInstance, ctx: RouteContext): void {
  const shells = new Map<string, Kept>()
  // 프로젝트(rid)마다 마지막에 연 터미널의 최근 출력 (12/14 피드백 19:34 2단계): 그 프로젝트의 대화만 terminal_read로 읽는다. rid 없이 연 것은 남기지 않는다
  const logs = new Map<string, Seen>()
  const far = new FarTerminals()
  app.addHook('onClose', async () => { for (const s of shells.values()) s.proc.kill() })
  ctx.terminalsBusy = () => busyShells(shells.values())
  const list = (): C.TerminalShells => ({
    shells: [...shells.values()].sort((a, b) => a.started.localeCompare(b.started)).map((s) => ({ id: s.id, ...(s.rid && { rid: s.rid }), cwd: s.cwd, started: s.started, ...(s.device && { device: s.device }), ...foreground(s.proc.process, s.shell) })),
  })
  /** 고른 기기의 ssh 주소와 계정 이름. 갈 수 없으면 그 까닭 */
  const sshTo = async (name: string): Promise<SshTarget & { label: string } | string> => {
    if (process.platform === 'win32') return t('이 컴퓨터에서는 다른 기기의 터미널을 열 수 없습니다', 'Terminals on other devices do not open from this computer')
    const d = (await ctx.devicesNow?.())?.devices.find((x) => x.name === name && !x.this)
    // 예제 모드의 지어낸 기기는 실제 Tailscale에서 찾지 않는다
    const found = d && !ctx.opts.sandbox ? await tailnetHost([d.name, ...(d.label ? [d.label] : [])]) : null
    const host = d && sshHost(d.name, readServerConfig([ctx.opts.backup?.dir, ctx.opts.personalDir]), found)
    if (!host) return t('그 기기를 찾지 못했습니다. 설정 › 서버의 기기 목록을 확인하세요', 'That device was not found. Check the device list in Settings › Server')
    const label = d.label ?? d.name
    const own = t(`위의 ssh 줄에서 @ 앞이 ${label}의 계정 이름인지`, `Check that the name before @ in the ssh line above is an account on ${label}`)
    // 그 기기의 앱이 옛 버전이면 계정 이름을 모른다
    const old = d.login ? '' : t(` ${label}의 앱을 업데이트하면 계정 이름을 저절로 맞춥니다.`, ` Updating the app on ${label} sets the account name for you.`)
    const denied = t(`${label}에 닿았지만 로그인이 거절됐습니다. ${own}, 이 컴퓨터의 ssh 공개 열쇠가 그 계정의 ~/.ssh/authorized_keys에 있는지 보세요.${old} Enter를 누르면 닫습니다.`, `${label} answered but refused the login. ${own}, and that this computer's ssh public key is in ~/.ssh/authorized_keys of that account.${old} Press Enter to close.`)
    return { host, label, ...(d.login && { login: d.login }), denied, failed: t(`${label}에 접속하지 못했거나 연결이 끊겼습니다. 그 맥의 시스템 설정 › 일반 › 공유에서 「원격 로그인」이 켜져 있는지 보세요. Enter를 누르면 닫습니다.`, `Could not connect to ${label}, or the connection was lost. Check that Remote Login is on in System Settings › General › Sharing on that Mac. Press Enter to close.`) }
  }
  const onlyHere = (req: FastifyRequest) => { if (!fromHere(req)) throw new WorkbenchError(403, remoteReason()) }

  app.get('/api/terminal/shells', replies(C.TerminalShells), async (req): Promise<C.TerminalShells> => { onlyHere(req); return list() })

  /** 셸 하나를 끝낸다 (화면의 사용자만). 셸이 끝나는 것을 잠깐 기다려, 돌려주는 목록에 끝낸 것이 남지 않게 한다 */
  app.delete<{ Params: { id: string } }>('/api/terminal/shells/:id', replies(C.TerminalShells), async (req): Promise<C.TerminalShells> => {
    onlyHere(req)
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('터미널은 사용자가 화면에서 끝냅니다', 'The user ends a terminal on the screen'))
    const s = shells.get(req.params.id)
    if (s) {
      s.proc.kill()
      for (let i = 0; i < 20 && shells.has(s.id); i++) await new Promise((r) => { setTimeout(r, 50) })
    }
    return list()
  })

  app.get('/api/terminal', replies(C.TerminalStatus), async (req): Promise<C.TerminalStatus> => {
    if (!fromHere(req)) return { available: false, reason: remoteReason() }
    const pty = await loadPty()
    if (typeof pty === 'string') return { available: false, reason: t(`터미널 부품을 읽지 못했습니다: ${pty}`, `Could not load the terminal module: ${pty}`) }
    return { available: true }
  })

  /**
   * 대화의 에이전트가 그 프로젝트 터미널의 최근 출력을 읽는다 (12/14 피드백 19:34 2단계 안 A: 묻지 않고 읽기, 가림, 읽은 기록).
   * 앱 MCP(terminal_read)가 이 컴퓨터에서 부른다. 이 컴퓨터가 서버면 이어진 다른 컴퓨터에도 물어(terminalFar.ts), 사용자가 마지막에 쓴 터미널의 것을 준다
   */
  app.get<{ Params: { id: string }; Querystring: { lines?: string } }>('/api/agent-chats/:id/terminal-read', replies(C.TerminalRead), async (req): Promise<C.TerminalRead> => {
    const no = (reason: string): C.TerminalRead => ({ ok: false, lines: 0, masked: 0, text: '', reason })
    if (!fromHere(req)) return no(remoteReason())
    const chats = ctx.agentChats
    if (!chats) return no(t('에이전트 대화가 꺼져 있습니다', 'Agent conversations are off'))
    const rid = chats.get(req.params.id).rid
    if (!readsTerminal(ctx.registry.agents, envOf(rid))) return no(t('사용자가 설정 › 에이전트 › 환경에서 이 환경의 터미널 출력 읽기를 껐습니다. 출력이 필요하면 사용자에게 붙여 달라고 하세요', 'The user turned off reading the terminal for this environment in Settings › Agents › Environments. Ask the user to paste the output if you need it'))
    const lines = Math.min(C.TERMINAL_LINES_MAX, Math.max(1, Math.floor(Number(req.query.lines)) || 80))
    // 다른 컴퓨터는 물음을 받은 때에 쉰 시간을 잰다: 여기도 묻는 때로 재어, 답을 기다린 시간을 이 컴퓨터의 터미널이 쉰 시간으로 세지 않는다
    const askedAt = Date.now()
    const { asked, got } = await far.ask(rid, lines, (m) => ctx.askDevices?.(m) ?? 0)
    const here = logs.get(rid)
    const all = [...(here ? [{ ...read(here, lines, askedAt), from: placeOf(undefined, here.device) }] : []), ...got.flatMap((s) => (s.lines ? [{ lines: s.lines, masked: s.masked, idle: s.idle, from: placeOf(s.machine, s.device) }] : []))]
    const last = all.sort((a, b) => a.idle - b.idle)[0]
    if (!last) {
      const off = got.filter((s) => s.off).map((s) => s.machine).join(', ')
      if (off) return no(t(`다른 컴퓨터(${off})의 설정 › 에이전트 › 환경에서 이 환경의 터미널 출력 읽기가 꺼져 있습니다. 출력이 필요하면 사용자에게 붙여 달라고 하세요`, `Reading the terminal is off for this environment in Settings › Agents › Environments on another computer (${off}). Ask the user to paste the output if you need it`))
      if (got.length < asked) return no(t('이 컴퓨터에는 이 프로젝트의 터미널이 없고, 이어진 다른 컴퓨터가 답하지 않았습니다. 그 컴퓨터가 잠들었거나 앱이 옛 버전일 수 있습니다', 'This computer has no terminal for this project, and another connected computer did not answer. It may be asleep or run an older app'))
      return no(t('이 컴퓨터와 이어진 다른 컴퓨터에서 이 프로젝트의 터미널을 연 적이 없습니다', 'No terminal for this project has been opened on this computer or a connected one'))
    }
    const n = last.lines.length, { masked, from } = last
    chats.noteTerminalRead(req.params.id, t(`터미널 출력 ${n}줄 읽음${from ? ` · ${from}` : ''}${masked ? ` · 가린 줄 ${masked}` : ''}`, `Read ${n} terminal lines${from ? ` · ${from}` : ''}${masked ? ` · ${masked} masked` : ''}`))
    return { ok: true, lines: n, masked, text: last.lines.join('\n'), ...(from && { from }) }
  })

  // 서버가 물은 것에 답한다: 이 컴퓨터의 설정이 끔이면 출력을 보내지 않고, 보내기 전에 가린다
  ctx.terminalShare = ({ ask, rid, lines }) => {
    const base = { ask, machine: machineName(), masked: 0, idle: 0 }
    if (!readsTerminal(ctx.registry.agents, envOf(rid))) return { ...base, off: true }
    const log = logs.get(rid)
    if (!log) return base
    const r = read(log, lines)
    return { ...base, ...r, lines: r.lines.map((l) => l.slice(0, C.TERMINAL_LINE_MAX)), ...(log.device && { device: log.device }) }
  }

  const mayRead = (rid: string) => readsTerminal(ctx.registry.agents, envOf(rid))
  const offReason = () => t('설정 › 에이전트 › 환경에서 이 환경의 터미널 출력 읽기를 껐습니다', 'Reading the terminal is off for this environment in Settings › Agents › Environments')
  const ranHere = (chat: string) => { try { return !!ctx.agentChats && !ctx.agentChats.get(chat).machine } catch { return false } }
  /** 대화가 넣은 명령이 끝났다 (1/1 피드백 13:38 안 A): 결과를 가려서 그 대화에 준다. 대화가 서버에서 돌면 서버로 보낸다 */
  const tellChat = async (run: RunFor, all: string[], device?: string): Promise<void> => {
    if (!mayRead(run.rid)) throw new Error(offReason())
    const raw = all.slice(-C.TERMINAL_DONE_LINES), lines = raw.map(maskSecrets)
    const done = { lines: lines.map((l) => l.slice(0, C.TERMINAL_LINE_MAX)), total: all.length, masked: lines.filter((l, i) => l !== raw[i]).length }
    const from = (machine?: string) => { const p = placeOf(machine, device); return p ? { from: p } : {} }
    if (ranHere(run.chat)) return ctx.agentChats?.terminalDone(run.chat, { ...done, ...from() })
    const sent = ctx.toServer?.(`/api/agent-chats/${encodeURIComponent(run.chat)}/terminal-done`, { ...done, ...from(machineName()) })
    if (!sent) throw new Error(t('그 대화를 찾지 못했습니다', 'That conversation was not found'))
    await sent
  }
  /** 다른 컴퓨터의 터미널에서 끝난 명령의 결과. 그 컴퓨터의 앱 서버가 기기 열쇠로만 보낸다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/terminal-done', replies(C.TerminalShared), async (req): Promise<C.TerminalShared> => {
    if (!fromDevice(ctx.opts)(req.headers)) throw new WorkbenchError(403, t('기기 열쇠가 맞지 않습니다', 'The device key does not match'))
    const done = parseBody(C.TerminalDone, req.body), chats = ctx.agentChats
    if (!chats) throw new WorkbenchError(409, t('에이전트 대화가 꺼져 있습니다', 'Agent conversations are off'))
    if (!mayRead(chats.get(req.params.id).rid)) throw new WorkbenchError(403, offReason())
    chats.terminalDone(req.params.id, done)
    return { ok: true }
  })
  /** 다른 컴퓨터의 앱 서버가 기기 열쇠로 보내는 답. 묻지 않은 답은 버린다 */
  app.post('/api/devices/terminal', replies(C.TerminalShared), async (req): Promise<C.TerminalShared> => {
    if (!fromDevice(ctx.opts)(req.headers)) throw new WorkbenchError(403, t('기기 열쇠가 맞지 않습니다', 'The device key does not match'))
    far.take(parseBody(C.TerminalShare, req.body))
    return { ok: true }
  })

  void app.register(async (scope) => {
    // open: 이을 셸의 id, 또는 new(새 셸. device면 그 기기에 ssh로). 없으면 그 프로젝트의 마지막 셸
    scope.get<{ Querystring: { rid?: string; open?: string; device?: string; cols?: string; rows?: string } }>('/api/terminal/ws', {
      websocket: true,
      preValidation: async (req, reply) => { if (!fromHere(req)) await reply.status(403).send({ error: remoteReason() }) },
    }, async (socket, req) => {
      const send = (m: C.TerminalOutput) => { if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m)) }
      const fail = (message: string) => { send({ t: 'error', message }); socket.close() }
      const pty = await loadPty()
      if (typeof pty === 'string') return fail(t(`터미널 부품을 읽지 못했습니다: ${pty}`, `Could not load the terminal module: ${pty}`))
      const { rid, open } = req.query
      // 다른 기기 (12/27 사용자가 고른 시안): 앱이 아는 기기의 이름만 받고, 이 컴퓨터에서 ssh로 들어간다. 그 기기의 앱 서버는 셸 요청을 받지 않는다
      const far = open === 'new' && req.query.device ? await sshTo(req.query.device) : null
      if (typeof far === 'string') return fail(far)
      // 기다리는 사이 화면이 떠났으면 아무도 보지 않을 셸을 새로 열지 않는다
      if (socket.readyState !== socket.OPEN) return
      const dim = (v: string | undefined, d: number) => Math.min(1000, Math.max(2, Number(v) || d))
      const size = { cols: dim(req.query.cols, 80), rows: dim(req.query.rows, 24) }
      // 고른 셸 → 없으면(그사이 끝남) 그 프로젝트에서 마지막에 연 셸 → 없으면 새 셸
      const kept = open === 'new' ? undefined : shells.get(open ?? '') ?? [...shells.values()].reverse().find((s) => s.rid === (rid || undefined))
      if (!kept && shells.size >= MAX_SHELLS) return fail(t(`터미널은 ${MAX_SHELLS}개까지 엽니다. 위의 「열린 터미널」에서 쓰지 않는 것을 골라 끝내세요`, `Up to ${MAX_SHELLS} terminals can be open. Pick one you do not use under Open terminals above and end it`))
      let s: Kept
      if (kept) s = kept
      else {
        const cwd = startDir(folderFor(rid, { appRoot: startRoot(ctx.opts.appRepo?.root, ctx.registry.workFolder), repoPath: ctx.repoPath }))
        try {
          s = { id: randomUUID(), ...(rid && { rid }), ...(far && { device: far.label }), cwd: far ? os.homedir() : cwd, ...(far ? openSsh(pty, far, size) : openShell(pty, cwd, size)), started: new Date().toISOString(), heard: Date.now(), log: new TermLog(), back: new TermBack(), ...(!far && { cloud: new CloudWatch() }), screens: new Set() }
        } catch (e) {
          return fail(t(`셸을 열지 못했습니다: ${messageOf(e)}`, `Could not start the shell: ${messageOf(e)}`))
        }
      }
      const { proc } = s
      // 마지막에 본 것이 맨 뒤 (rid로 다시 열 때 그것을 잇는다)
      shells.delete(s.id); shells.set(s.id, s)
      // 에이전트가 읽는 것은 그 프로젝트의 셸 가운데 사용자가 마지막에 본 것. 다른 기기에 들어간 터미널은 그 기기의 이름과 함께 준다: 이 컴퓨터의 출력으로 잘못 읽지 않게
      if (s.rid) logs.set(s.rid, { log: s.log, used: Date.now(), ...(s.device && { device: s.device }) })
      send({ t: 'start', id: s.id, ...(s.rid && { rid: s.rid }), ...(s.device && { device: s.device }), cwd: s.cwd, shell: s.shell, ...(kept && { back: s.back.text() }) })
      const screen = (m: C.TerminalOutput) => { send(m); if (m.t === 'exit') socket.close() }
      s.screens.add(screen)
      if (kept) proc.resize(size.cols, size.rows)
      else {
        const tell = (state: 'sent' | 'failed' | 'none', why?: string) => { for (const f of s.screens) f({ t: 'run', state, ...(why && { why }) }) }
        s.run = new RunWatch({
          log: s.log, heard: () => s.heard, ...(!s.device && { waits: () => shellWaits(proc, s.shell) }), dropped: () => tell('none'),
          done: (run, lines) => void tellChat(run, lines, s.device).then(() => tell('sent'), (e: unknown) => tell('failed', messageOf(e))),
        })
        proc.onData((d) => {
          s.heard = Date.now(); s.log.add(d); s.back.add(d)
          for (const f of s.screens) f({ t: 'out', d })
          for (const o of s.cloud?.out(d) ?? []) ctx.cloudOpened?.(o.chat, o.session)
        })
        proc.onExit(({ exitCode }) => { shells.delete(s.id); s.run?.stop(); for (const f of s.screens) f({ t: 'exit', code: exitCode }) })
      }
      socket.on('message', (raw: Buffer) => {
        if (!shells.has(s.id)) return
        let m: C.TerminalInput
        try {
          const r = C.TerminalInput.safeParse(JSON.parse(raw.toString('utf8')))
          if (!r.success) return
          m = r.data
        } catch { return }
        if (m.t === 'in') {
          const seen = s.rid ? logs.get(s.rid) : undefined
          if (seen?.log === s.log) seen.used = Date.now()
          s.cloud?.put(m.d); s.run?.typed(m.d); proc.write(m.d)
        }
        else if (m.t === 'run') {
          const run = m.chat && m.rid && mayRead(m.rid) ? { chat: m.chat, rid: m.rid } : undefined
          s.run?.put(run)
          for (const f of s.screens) f({ t: 'run', state: run ? 'wait' : 'none' })
        }
        else proc.resize(m.cols, m.rows)
      })
      socket.on('close', () => { s.screens.delete(screen) })
    })
  })
}
