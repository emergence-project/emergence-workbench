/**
 * Codex 계정의 남은 한도와 크레딧을 새로 묻기 (명세 137 PR 1). Codex가 스스로 적는 기록(agentLimits.ts)은 그 계정이 돈 뒤에만 새로워진다.
 * - 설치된 codex의 `codex app-server`(표준 입출력 JSON-RPC)에 account/rateLimits/read를 묻는다. 대화(thread)도 차례(turn)도 열지 않아 모델을 부르지 않는다.
 *   이름과 칸은 공식 문서(https://developers.openai.com/codex/app-server)와 codex 0.170.0의 `codex app-server generate-ts`로 확인했다. app-server는 실험판이라 바뀔 수 있다.
 * - 이름이 바뀌거나, 거절하거나, 20초 안에 답이 없으면 undefined (던지지 않는다). 그러면 크레딧은 모름으로 남아 그 계정으로 저절로 잇지 않는다.
 */
import { spawn } from 'node:child_process'
import { AcpConnection } from './acpConnection.js'
import { acpEnv } from './agentKinds.js'
import type { ExtraUsage, Limits, LimitWindow } from './agentLimits.js'
import { stopChild } from './childStop.js'
import { codexBin } from './codexCli.js'

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})

/** 답(GetAccountRateLimitsResponse)에서 한도와 크레딧. extra: 어느 한도에든 크레딧이 있으면 on, 계정의 한도에 둘 다 없음이 적혀 있으면 off, 모자라면 none */
export function codexUsage(answer: unknown, now = new Date()): Limits | undefined {
  const a = obj(answer), main = obj(a.rateLimits)
  if (!Object.keys(main).length) return undefined
  const out: Limits = { at: now.toISOString() }
  for (const [slot, w] of [['five', obj(main.primary)], ['week', obj(main.secondary)]] as const) {
    if (typeof w.usedPercent !== 'number') continue
    const win: LimitWindow = { used: Math.max(0, Math.min(100, Math.round(w.usedPercent * 10) / 10)), ...(typeof w.resetsAt === 'number' && { resetsAt: new Date(w.resetsAt * 1000).toISOString() }) }
    out[typeof w.windowDurationMins === 'number' ? (w.windowDurationMins <= 600 ? 'five' : 'week') : slot] = win
  }
  const own = obj(main.credits), all = [own, ...Object.values(obj(a.rateLimitsByLimitId)).map((x) => obj(obj(x).credits))]
  const extra: ExtraUsage = all.some((c) => c.hasCredits === true || c.unlimited === true) ? 'on' : own.hasCredits === false && own.unlimited === false ? 'off' : 'none'
  return { ...out, extra }
}

/** 그 계정(env의 CODEX_HOME, 빈 값 = 이 컴퓨터)의 사용량을 묻는 함수 */
export const codexUsageOf = (configDir: string) => async (env: Record<string, string>): Promise<Limits | undefined> => {
  const bin = codexBin(configDir)
  if (!bin) return undefined
  const { CODEX_HOME: home, ...rest } = { ...acpEnv(), ...env }
  const proc = spawn(bin, ['app-server'], { env: home ? { ...rest, CODEX_HOME: home } : rest, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  proc.stdin.on('error', () => {}) // 띄우지 못했거나 먼저 끝났다: 아래 요청이 실패한다
  let timer: NodeJS.Timeout | undefined
  try {
    const conn = new AcpConnection(proc, () => {}, async () => { throw new Error('not supported') })
    const ask = async () => {
      await conn.request('initialize', { clientInfo: { name: 'emergence-workbench', title: null, version: '1' }, capabilities: null })
      conn.notify('initialized', {})
      return codexUsage(await conn.request('account/rateLimits/read', {}))
    }
    return await Promise.race([ask(), new Promise<undefined>((r) => { timer = setTimeout(() => r(undefined), 20_000) })])
  } catch { return undefined } finally { clearTimeout(timer); stopChild(proc) }
}
