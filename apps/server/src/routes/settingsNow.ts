// 지금 켜진 설정의 값을 읽기만 한다 (12/27 「설정 읽기 도구 만들어」, 중앙 대화의 MCP app_version settings: true).
// 값은 화면이 쓰는 계산에서 얻는다: 기기 = 기기 관리(devices.ts), 피드백 = 서버의 값(serverRelay.ts), 동시 실행 = 줄 세우기(agentChatsView.ts), 격리 = agentIsolation.ts.
// 설정 화면의 GET /api/settings/agents는 서버와 맞춘 맥에서 서버 값을 이 맥 설정에 적으므로 부르지 않는다.
// 주소가 /api/agent-central 아래가 아닌 까닭: 그 아래는 서버로 넘어가(chatPlace.ts) 서버에 닿지 않을 때 아무것도 읽지 못한다
import type { FastifyInstance } from 'fastify'
import { compactPctOf } from '@rw/core'
import * as C from '@rw/core/contract/settingsNow'
import { isolationHere } from '../agentIsolation.js'
import { replies } from '../contract.js'
import { readServerConfig, type ServerConfig } from '../deviceServer.js'
import { readFeedbackCloud } from '../feedbackCloud.js'
import { maskSecrets } from '../mcpCentralRead.js'
import { installedPlugins } from '../plugins/index.js'
import { readServerSettings, remoteServer, serverName } from '../serverRelay.js'
import type { RouteContext } from './context.js'

/** 까닭 글에서 서버의 주소 · 열쇠와 주소 꼴을 뺀다 (닿지 못한 오류에는 주소가 섞인다) */
export function plainReason(e: unknown, cfg?: Pick<ServerConfig, 'url' | 'secret'> | null): string {
  let s = e instanceof Error ? e.message : String(e)
  const host = (() => { try { return cfg ? new URL(cfg.url).hostname : '' } catch { return '' } })()
  for (const x of [cfg?.secret, cfg?.url, host]) if (x) s = s.replaceAll(x, '<address>')
  s = s.replace(/\bhttps?:\/\/[^\s'")]+/gi, '<address>')
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.ts\.net\b/gi, '<address>')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '<address>')
    .replace(/(?<![\w:])\[?(?:[0-9a-f]{1,4}:){2,}[0-9a-f:]*\]?/gi, '<address>')
  return maskSecrets(s).slice(0, 200)
}

export function registerSettingsNow(app: FastifyInstance, ctx: RouteContext): void {
  const { opts, registry } = ctx
  app.get('/api/settings/now', replies(C.SettingsNow), async (): Promise<C.SettingsNow> => {
    const mine = registry.agents
    const unread: C.SettingsNow['unread'] = {}
    const config = readServerConfig([opts.backup?.dir, opts.personalDir])
    const reason = (e: unknown) => plainReason(e, config)

    const seen = await ctx.devicesNow?.().catch((e: unknown) => { unread.devices = reason(e); return undefined })
    if (!seen) unread.devices ??= 'the device list is not ready'
    const help = ctx.feedbackHelp?.info()
    const devices = seen?.devices.map((d) => {
      const helper = d.this ? help : d.helper
      return {
        name: d.label ?? d.name, this: d.this, online: d.online, seen: d.seen, ...(d.server && { server: true as const }),
        ...(d.version && { version: d.version }), ...(d.build?.pr && { pr: d.build.pr }), ...(d.build && { behind: d.build.behind, ahead: d.build.ahead }),
        ...(helper && { helper: { slots: helper.slots, busy: helper.busy } }),
      }
    })
    const sv = seen?.server
    const server = sv
      ? { name: sv.label ?? sv.machine, this: sv.this, ...(sv.reached && { reached: sv.reached }), ...(sv.error && { error: reason(sv.error) }) }
      : config && !opts.sandbox ? { name: serverName(config), this: !remoteServer(opts) } : null

    // 맡기기 · 합치기 · 한도 · 검수는 서버가 따로 있으면 서버의 값. 닿지 않으면 이 맥 값으로 대신하지 않는다
    const remote = remoteServer(opts)
    const proposals = installedPlugins().some((p) => p.manifest.id === 'proposals')
    let feedback: C.SettingsNow['feedback']
    if (!remote) feedback = { pick: mine.feedback, merge: mine.merge, minutes: mine.minutes, screens: proposals ? mine.screens : null }
    else {
      try {
        const { raw, got } = await readServerSettings(remote, mine, {}, opts.chatPlace?.fetch)
        // 옛 서버가 보내지 않은 칸은 이 맥 값으로 채워지므로 뺀다
        const has = (k: string) => !!raw && typeof raw === 'object' && k in raw
        feedback = { place: serverName(remote), ...(has('feedback') && { pick: got.feedback }), ...(has('merge') && { merge: got.merge }), ...(has('minutes') && { minutes: got.minutes }), ...(has('screens') && { screens: got.screens }) }
      } catch (e) { unread.feedback = `could not read them from the server: ${reason(e)}` }
    }

    if (!opts.feedbackDir) unread.cloud = 'this app has no feedback folder'
    const load = ctx.agentChats?.loadView()
    if (!load || !ctx.chatCap) unread.chats = 'conversations are not ready'
    return {
      server, ...(devices && { devices }), ...(seen && !seen.shared && { alone: true as const }),
      ...(feedback && { feedback }), appFixes: !!ctx.agentChats?.app,
      ...(opts.feedbackDir && { cloud: readFeedbackCloud(opts.feedbackDir).enabled }),
      ...(load && ctx.chatCap && { chats: { ...(mine.limits?.chats && { picked: mine.limits.chats }), cap: ctx.chatCap, ...load } }),
      compact: { central: compactPctOf(mine.limits, true), other: compactPctOf(mine.limits, false) },
      answers: { questions: mine.questions, instructions: mine.instructions, at: mine.at },
      isolation: isolationHere(), unread,
    }
  })
}
