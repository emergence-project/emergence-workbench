// 터미널 (오른쪽 사이드바 › 터미널, terminal.ts): 이 컴퓨터의 화면에서만 셸을 연다. 폰 · 다른 기기에서 온 요청은 막는다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { envOf, readsTerminal } from '@rw/core'
import * as C from '@rw/core/contract/terminal'
import type { IPty } from '@lydell/node-pty'
import { replies } from '../contract.js'
import { sameComputer } from '../hostGuard.js'
import { t } from '../i18n.js'
import { maskSecrets } from '../mcpCentralRead.js'
import { folderFor, loadPty, messageOf, openShell, startDir, TermLog } from '../terminal.js'
import { startRoot } from '../workFolder.js'
import type { RouteContext } from './context.js'

/** 한꺼번에 여는 셸 수 (창을 여러 개 열어 둘 때) */
const MAX_SHELLS = 8

// 연결(socket)이 없는 요청(테스트의 injectWS)은 어디서 왔는지 모르니 막는다
const fromHere = (req: FastifyRequest) => sameComputer({ headers: req.headers, remoteAddress: req.socket?.remoteAddress })
const remoteReason = () => t('터미널은 이 컴퓨터에서 연 화면에서만 씁니다', 'The terminal works only in a window opened on this computer')

export function registerTerminal(app: FastifyInstance, ctx: RouteContext): void {
  const shells = new Set<IPty>()
  // 프로젝트(rid)마다 마지막에 연 터미널의 최근 출력 (12/14 피드백 19:34 2단계): 그 프로젝트의 대화만 terminal_read로 읽는다. rid 없이 연 것은 남기지 않는다
  const logs = new Map<string, TermLog>()
  app.addHook('onClose', async () => { for (const p of shells) p.kill() })

  app.get('/api/terminal', replies(C.TerminalStatus), async (req): Promise<C.TerminalStatus> => {
    if (!fromHere(req)) return { available: false, reason: remoteReason() }
    const pty = await loadPty()
    if (typeof pty === 'string') return { available: false, reason: t(`터미널 부품을 읽지 못했습니다: ${pty}`, `Could not load the terminal module: ${pty}`) }
    return { available: true }
  })

  /**
   * 대화의 에이전트가 그 프로젝트 터미널의 최근 출력을 읽는다 (12/14 피드백 19:34 2단계 안 A: 묻지 않고 읽기, 가림, 읽은 기록).
   * 앱 MCP(terminal_read)가 이 컴퓨터에서 부른다. 터미널은 이 컴퓨터의 화면에서만 열리므로, 다른 컴퓨터에서 연 터미널은 읽지 못한다
   */
  app.get<{ Params: { id: string }; Querystring: { lines?: string } }>('/api/agent-chats/:id/terminal-read', replies(C.TerminalRead), async (req): Promise<C.TerminalRead> => {
    const no = (reason: string): C.TerminalRead => ({ ok: false, lines: 0, masked: 0, text: '', reason })
    if (!fromHere(req)) return no(remoteReason())
    const chats = ctx.agentChats
    if (!chats) return no(t('에이전트 대화가 꺼져 있습니다', 'Agent conversations are off'))
    const rid = chats.get(req.params.id).rid
    if (!readsTerminal(ctx.registry.agents, envOf(rid))) return no(t('사용자가 설정 › 에이전트 › 환경에서 이 환경의 터미널 출력 읽기를 껐습니다. 출력이 필요하면 사용자에게 붙여 달라고 하세요', 'The user turned off reading the terminal for this environment in Settings › Agents › Environments. Ask the user to paste the output if you need it'))
    const log = logs.get(rid)
    if (!log) return no(t('이 컴퓨터에서 이 프로젝트의 터미널을 연 적이 없습니다. 다른 컴퓨터에서 연 터미널은 읽지 못합니다', 'No terminal for this project has been opened on this computer. A terminal opened on another computer cannot be read'))
    const raw = log.tail(Math.min(500, Math.max(1, Number(req.query.lines) || 80)))
    const shown = raw.map(maskSecrets)
    const masked = shown.filter((l, i) => l !== raw[i]).length
    chats.noteTerminalRead(req.params.id, t(`터미널 출력 ${shown.length}줄 읽음${masked ? ` · 가린 줄 ${masked}` : ''}`, `Read ${shown.length} terminal lines${masked ? ` · ${masked} masked` : ''}`))
    return { ok: true, lines: shown.length, masked, text: shown.join('\n') }
  })

  void app.register(async (scope) => {
    scope.get<{ Querystring: { rid?: string; cols?: string; rows?: string } }>('/api/terminal/ws', {
      websocket: true,
      preValidation: async (req, reply) => { if (!fromHere(req)) await reply.status(403).send({ error: remoteReason() }) },
    }, async (socket, req) => {
      const send = (m: C.TerminalOutput) => { if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m)) }
      const fail = (message: string) => { send({ t: 'error', message }); socket.close() }
      const pty = await loadPty()
      if (typeof pty === 'string') return fail(t(`터미널 부품을 읽지 못했습니다: ${pty}`, `Could not load the terminal module: ${pty}`))
      if (shells.size >= MAX_SHELLS) return fail(t(`터미널은 ${MAX_SHELLS}개까지 엽니다`, `Up to ${MAX_SHELLS} terminals can be open`))
      const size = (v: string | undefined, d: number) => Math.min(1000, Math.max(2, Number(v) || d))
      const cwd = startDir(folderFor(req.query.rid, { appRoot: startRoot(ctx.opts.appRepo?.root, ctx.registry.workFolder), repoPath: ctx.repoPath }))
      let proc: IPty
      let shell: string
      try { ({ proc, shell } = openShell(pty, cwd, { cols: size(req.query.cols, 80), rows: size(req.query.rows, 24) })) } catch (e) {
        return fail(t(`셸을 열지 못했습니다: ${messageOf(e)}`, `Could not start the shell: ${messageOf(e)}`))
      }
      shells.add(proc)
      const log = new TermLog()
      if (req.query.rid) logs.set(req.query.rid, log)
      send({ t: 'start', cwd, shell })
      proc.onData((d) => { log.add(d); send({ t: 'out', d }) })
      proc.onExit(({ exitCode }) => { shells.delete(proc); send({ t: 'exit', code: exitCode }); socket.close() })
      socket.on('message', (raw: Buffer) => {
        let m: C.TerminalInput
        try {
          const r = C.TerminalInput.safeParse(JSON.parse(raw.toString('utf8')))
          if (!r.success) return
          m = r.data
        } catch { return }
        if (m.t === 'in') proc.write(m.d)
        else proc.resize(m.cols, m.rows)
      })
      socket.on('close', () => { if (shells.delete(proc)) proc.kill() })
    })
  })
}
