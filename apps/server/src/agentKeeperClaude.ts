/**
 * Claude 대화의 이음 (명세 162): Agent SDK의 spawnClaudeCodeProcess로 백그라운드 실행기의 에이전트에 잇는다 (층은 agentKeeper.ts).
 *
 * 다시 붙은 새 query()는 initialize를 다시 보내고, Claude Code는 답이 없는 허락 물음을 다시 준다. 그 밖에 꺼진 동안 남은 요청은 여기서 답한다.
 * - 훅의 물음: 빈 답. 훅은 순서로 매긴 번호로 불려, 새 버전의 훅 구성이 다르면 엉뚱한 훅이 돈다.
 * - 앞의 앱이 받고 답하지 못한 앱 도구 호출: 결과를 모른다는 오류. 저절로 다시 부르지 않는다 (올리기 · 합치기가 두 번 되지 않게).
 */
import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import type { SpawnedProcess, SpawnOptions } from '@anthropic-ai/claude-agent-sdk'
import { type Keeper, openKeeper } from './agentKeeper.js'

/** 끊긴 앱 도구 호출에 주는 말 (에이전트가 읽는다) */
export const CUT_CALL = 'The app restarted while this tool was running, so its result is unknown. It may or may not have taken effect. Check the current state first, and call it again only if it did not take effect.'

type Control = { type?: string; uuid?: string; request_id?: string; request?: { subtype?: string; message?: { id?: unknown; method?: string } } }
const read = (l: string): Control => { try { const v: unknown = JSON.parse(l); return v && typeof v === 'object' ? v : {} } catch { return {} } }
const answer = (id: string, response: object) => JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id, response } })

/** 다시 붙었을 때 꺼진 동안의 줄 하나를 어떻게 할까: 답을 주면 그것을 보내고 줄은 넘기지 않는다. drop = 버린다, pass = 새 query()에 넘긴다 */
export function leftover(l: string, seenBefore: boolean, open: boolean): { answer: string } | 'drop' | 'pass' {
  const m = read(l), sub = m.request?.subtype
  if (m.type === 'control_response') return 'drop' // 앞의 앱이 물은 것의 답
  if (m.type !== 'control_request' || !m.request_id) return 'pass'
  if (!open || sub === 'can_use_tool') return 'drop' // 이미 답했거나, initialize 뒤에 다시 온다
  if (sub === 'hook_callback') return { answer: answer(m.request_id, {}) }
  if (sub === 'mcp_message' && seenBefore) {
    const id = m.request?.message?.id
    return { answer: answer(m.request_id, { mcp_response: id === undefined ? { jsonrpc: '2.0', result: {}, id: 0 } : { jsonrpc: '2.0', id, error: { code: -32000, message: CUT_CALL } } }) }
  }
  return seenBefore ? 'drop' : 'pass'
}

/** SDK가 넘기지 않고 삼키는 줄이 있어도 이만큼 뒤에는 다 읽은 것으로 본다 */
const CAUGHT_MS = 5_000

export interface ClaudeLink {
  spawn: (o: SpawnOptions) => SpawnedProcess
  /** SDK가 준 메시지의 줄 번호 (uuid로 찾는다). 대화 파일에 적은 뒤 keeper.ack에 준다 */
  numberOf: (uuid: string) => number | undefined
  keeper: () => Keeper | undefined
  /** 그 줄의 사건을 대화가 다 처리했다 */
  took: (n: number | undefined) => void
  /** 다시 붙었을 때: 꺼진 사이의 줄을 다 처리했다 */
  caught: Promise<void>
  /** 에이전트를 바로 끝낸다. SDK의 중단은 입력을 닫고 2초를 더 기다리므로, 그동안 옛 벽으로 새 명령을 돌릴 수 있다 */
  cut: () => void
  /** 대화를 닫는다. 아직 뜨는 중이면 뜬 뒤에 닫는다 */
  close: () => void
}

/** attach가 있으면 그 백그라운드 실행기(attachKeeper로 붙은 것)에 잇고, 없으면 새로 띄운다 */
export function claudeLink(o: { root: string; attach?: { keeper: Keeper; from: number }; onOpen?: (k: Keeper) => void; onSpawned?: (pid: number) => void }): ClaudeLink {
  let keeper: Keeper | undefined, closed = false
  const numbers = new Map<string, number>()
  /** 꺼진 사이의 줄(uuid가 있는 것) 가운데 아직 처리하지 않은 것. all = 다 받았다 */
  const missed = new Set<number>()
  let all = false, catchUp!: () => void
  const caught = new Promise<void>((ok) => { catchUp = ok })
  const check = () => { if (all && !missed.size) catchUp() }
  const spawn = (cmd: SpawnOptions): SpawnedProcess => {
    const events = new EventEmitter(), stdout = new PassThrough()
    const early: (() => void)[] = []
    const later = (f: () => void) => { if (keeper) f(); else early.push(f) }
    const state: { killed: boolean; exitCode: number | null; signalCode: NodeJS.Signals | null } = { killed: false, exitCode: null, signalCode: null }
    let rest = ''
    const stdin = new Writable({
      decodeStrings: false,
      write(d: string | Buffer, _e, done) {
        const parts = (rest + d.toString()).split('\n')
        rest = parts.pop()!
        for (const l of parts) if (l) later(() => keeper!.input(l))
        done()
      },
      final(done) { later(() => keeper!.endInput()); done() },
    })
    const finish = (code: number | null, signal: NodeJS.Signals | null) => {
      if (state.exitCode !== null || state.signalCode) return
      state.exitCode = code; state.signalCode = signal
      stdout.end()
      events.emit('exit', code, signal)
    }
    void (async () => {
      const k = o.attach ? o.attach.keeper : await openKeeper(o.root, { command: cmd.command, args: cmd.args, cwd: cmd.cwd, env: cmd.env })
      keeper = k
      if (closed) { k.close(); finish(null, 'SIGTERM'); return }
      if (k.hello.pid !== undefined && !o.attach) o.onSpawned?.(k.hello.pid)
      o.onOpen?.(k)
      for (const f of early.splice(0)) f()
      const waiting = new Set(k.hello.open.map((x) => x.n))
      const old = (n: number, l: string): boolean => {
        const r = leftover(l, n <= k.hello.sent, waiting.delete(n))
        if (typeof r === 'object') k.input(r.answer)
        return r === 'pass'
      }
      // 앞의 앱이 이미 적은 줄 가운데 답이 없는 요청
      if (o.attach) for (const x of k.hello.open) if (x.n <= o.attach.from) old(x.n, x.l)
      if (!o.attach || k.hello.last <= o.attach.from) all = true
      else setTimeout(catchUp, CAUGHT_MS).unref()
      check()
      k.listen({
        line: (n, l) => {
          const late = !!o.attach && n <= k.hello.last, pass = !late || old(n, l), id = read(l).uuid
          if (late && pass && id) missed.add(n)
          if (late && n === k.hello.last) { all = true; check() }
          if (!pass) return
          if (id) numbers.set(id, n)
          stdout.write(`${l}\n`)
        },
        exit: (x) => finish(x.code, x.signal),
      })
    })().catch((e: unknown) => { stdout.end(); events.emit('error', e instanceof Error ? e : new Error(String(e))) })
    cmd.signal.addEventListener('abort', () => { state.killed = true; later(() => keeper!.kill('SIGTERM')) }, { once: true })
    const proc = Object.assign(events, { stdin, stdout, ...state, kill(signal: NodeJS.Signals) { state.killed = true; later(() => keeper!.kill(signal)); return true } })
    // Object.assign은 그때의 값으로 베낀다: SDK가 이미 꺼진 것을 모르고 exit을 끝없이 기다리지 않게 지금 값을 읽게 바꾼다
    return Object.defineProperties(proc, { killed: { get: () => state.killed }, exitCode: { get: () => state.exitCode }, signalCode: { get: () => state.signalCode } })
  }
  const took = (n: number | undefined) => { if (n === undefined || !missed.size) return; for (const x of missed) if (x <= n) missed.delete(x); check() }
  return { spawn, took, caught, keeper: () => keeper, cut: () => (keeper ?? o.attach?.keeper)?.kill('SIGTERM'), close: () => { closed = true; (keeper ?? o.attach?.keeper)?.close() }, numberOf: (u) => { const n = numbers.get(u); if (n !== undefined) for (const [k, v] of numbers) { if (v > n) break; numbers.delete(k) } return n } }
}
