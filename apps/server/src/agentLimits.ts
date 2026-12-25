// 계정마다 남은 한도 (11/20 시안 4절 "Claude · Codex 계정마다 5시간 · 이번 주 한도 막대"):
// 그 에이전트가 이 컴퓨터에 남기는 마지막 사용 정보에서 읽는다. 한 번도 안 돌았거나 못 읽으면 없음(화면은 「아직 모름」).
// - Claude: 대화가 도는 동안 Claude Code가 보내는 rate_limit_event(agentRunner.ts)를 계정 폴더마다 적어 둔다(설정 폴더 agent-limits.json).
//   utilization은 0–1 비율(100을 넘는 값은 이미 %), resetsAt은 초.
// - Codex: 계정 폴더(CODEX_HOME)의 sessions/연/월/일/rollout-*.jsonl 마지막 줄들의 rate_limits
//   (primary · secondary = { used_percent, window_minutes, resets_at(초) 또는 resets_in_seconds }).
//   새 Codex는 끝난 rollout을 zstd로 줄여 rollout-*.jsonl.zst로 둔다(11/28 맥에서 확인: 모두 .zst였고 .jsonl만 읽어 막대가 늘 「아직 모름」이었다).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

export interface LimitWindow { used: number; resetsAt?: string }
/** 추가 사용량(한도를 넘으면 쓴 만큼 돈을 냄)이 켜져 있나. none = 물어본 답에 그 칸이 없음 */
export type ExtraUsage = 'on' | 'off' | 'none'
/** extra는 물어본 답에만 있다 (usageLimits). 읽을 때는 빼고 claudeExtra로 준다 */
export interface Limits { five?: LimitWindow; week?: LimitWindow; at: string; extra?: ExtraUsage }
interface Saved extends Limits { extraAt?: string }
/** 추가 사용량 · 크레딧이 없다는 답을 믿는 시간. 사용자가 웹에서 켜거나 살 수 있어 오래된 답은 모름으로 본다 */
export const EXTRA_FRESH_MS = 60 * 60_000
/** 저절로 잇기 바로 앞에 믿는 시간 (nextAccounts.ts). 더 오래됐으면 새로 읽고 잇는다 */
export const GO_FRESH_MS = 10 * 60_000

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const iso = (sec: number | undefined) => (sec === undefined ? undefined : new Date(sec * 1000).toISOString())
const pct = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10))

let file: string | undefined
let saved: Record<string, Saved> | undefined

/** 적어 둘 파일 (앱 서버가 시작할 때). 없으면 앱이 도는 동안만 기억한다 */
export function setLimitsFile(f: string | undefined): void { file = f; saved = undefined }

const EXTRAS: readonly ExtraUsage[] = ['on', 'off', 'none']
function load(): Record<string, Saved> {
  if (saved) return saved
  let v: unknown
  try { v = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : {} } catch { v = {} }
  saved = {}
  for (const [k, x] of Object.entries(obj(v))) {
    const o = obj(x)
    const win = (w: unknown): LimitWindow | undefined => { const y = obj(w); const used = num(y.used); return used === undefined ? undefined : { used, ...(typeof y.resetsAt === 'string' && { resetsAt: y.resetsAt }) } }
    const five = win(o.five), week = win(o.week)
    const extra = EXTRAS.find((e) => e === o.extra)
    if (typeof o.at === 'string') saved[k] = { ...(five && { five }), ...(week && { week }), at: o.at, ...(extra && typeof o.extraAt === 'string' && { extra, extraAt: o.extraAt }) }
  }
  return saved
}

const keyOf = (dir: string | undefined) => path.resolve(dir || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))

/** Claude Code의 rate_limit_event 하나를 그 계정 폴더(dir, 없으면 이 컴퓨터)의 값으로 적는다 */
export function noteClaudeLimit(dir: string | undefined, info: unknown): void {
  const i = obj(info)
  const win = (w: unknown): LimitWindow | undefined => {
    const y = obj(w); const u = num(y.utilization)
    return u === undefined ? undefined : { used: pct(u > 1 ? u : u * 100), ...(num(y.resetsAt) !== undefined && { resetsAt: iso(num(y.resetsAt)) }) }
  }
  const all = obj(i.unifiedWindows)
  let five = win(all.five_hour), week = win(all.seven_day)
  if (!five && !week) {
    const one = win(i)
    if (i.rateLimitType === 'five_hour') five = one
    else if (i.rateLimitType === 'seven_day') week = one
  }
  if (!five && !week) return
  const store = load()
  const k = keyOf(dir)
  store[k] = { ...store[k], ...(five && { five }), ...(week && { week }), at: new Date().toISOString() }
  if (!file) return
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`) } catch { /* 다음에 다시 적는다 */ }
}

export const claudeLimits = (dir: string | undefined): Limits | undefined => fresh(load()[keyOf(dir)])
/** 추가 사용량을 물어본 때 (ms). 묻지 않았으면 undefined */
export const claudeExtraAt = (dir: string | undefined): number | undefined => { const at = load()[keyOf(dir)]?.extraAt; return at === undefined ? undefined : Date.parse(at) }
/** 추가 사용량이 켜져 있나. 묻지 않았거나 답이 within보다 오래됐으면 undefined. 켜짐은 오래돼도 켜짐이다 */
export function claudeExtra(dir: string | undefined, within = EXTRA_FRESH_MS): ExtraUsage | undefined {
  const extra = load()[keyOf(dir)]?.extra, at = claudeExtraAt(dir)
  return extra === 'on' || at !== undefined && Date.now() - at <= within ? extra : undefined
}

/**
 * Claude Code의 /usage 자료(SDK의 get_usage 답, 11/30)에서 5시간 · 주간 한도. 계획 한도가 없는 계정(API 키 등)이면 없음.
 * rate_limit_event는 값이 바뀔 때 한 창씩만 와서 오래 쓴 계정도 빈 채로 남았다(11/30 맥: 중앙 · 피드백을 맡은 계정이 비어 있었음)
 */
export function usageLimits(answer: unknown, now = new Date()): Limits | undefined {
  const rl = obj(obj(answer).rate_limits)
  const win = (w: unknown): LimitWindow | undefined => {
    const y = obj(w); const u = num(y.utilization)
    if (u === undefined) return undefined
    const at = typeof y.resets_at === 'string' && !Number.isNaN(Date.parse(y.resets_at)) ? new Date(y.resets_at).toISOString() : undefined
    return { used: pct(u), ...(at && { resetsAt: at }) }
  }
  const five = win(rl.five_hour), week = win(rl.seven_day)
  // 추가 사용량: SDK 타입(sdk.d.ts)의 extra_usage.is_enabled. 요금제에 없으면 칸이 없다
  const on = obj(rl.extra_usage).is_enabled, extra: ExtraUsage = on === true ? 'on' : on === false ? 'off' : 'none'
  return five || week ? { ...(five && { five }), ...(week && { week }), at: now.toISOString(), extra } : undefined
}

/** 새로 읽은 한도를 그 계정 폴더(dir, 없으면 이 컴퓨터)의 값으로 바꿔 적는다 */
export function saveClaudeLimits(dir: string | undefined, l: Limits): void {
  const store = load(), was = store[keyOf(dir)]
  store[keyOf(dir)] = l.extra ? { ...l, extraAt: l.at } : { ...l, ...(was?.extra && { extra: was.extra, extraAt: was.extraAt }) }
  if (!file) return
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`) } catch { /* 다음에 다시 적는다 */ }
}

/** 가장 최근 rollout 파일 몇 개의 끝에 적힌 rate_limits와 앱이 Codex에 물은 답(codexUsage.ts) 가운데 새것 */
export function codexLimits(dir: string): Limits | undefined {
  const asked = load()[keyOf(dir)]
  for (const f of recentRollouts(dir)) {
    const got = lastRateLimits(tail(f))
    if (got) return fresh(asked && Date.parse(asked.at) > Date.parse(got.at) ? asked : got)
  }
  return fresh(asked)
}

/**
 * 한도를 넘으면 쓸 크레딧이 있는 Codex 계정인가. 기록과 앱이 물은 답(codexUsage.ts) 가운데 새것으로 본다.
 * 없음(false)은 within 안의 답이 없다고 할 때만, 적힌 것이 없거나 모자라거나 오래됐으면 undefined(모름). 있음은 오래돼도 있음이다
 */
export function codexCredits(dir: string, within = EXTRA_FRESH_MS): boolean | undefined {
  const s = load()[keyOf(dir)], asked = s?.extraAt ? { has: s.extra === 'on' ? true : s.extra === 'off' ? false : undefined, at: Date.parse(s.extraAt) } : undefined
  const wrote = rolloutCredits(dir), last = asked && !(wrote && wrote.at > asked.at) ? asked : wrote
  return last?.has === true || last && Date.now() - last.at <= within ? last.has : undefined
}
/** 기록의 rate_limits.credits: has_credits · unlimited (openai/codex codex-rs/protocol/src/protocol.rs CreditsSnapshot). 때를 모르면 아주 오래된 것으로 */
function rolloutCredits(dir: string): { has: boolean | undefined; at: number } | undefined {
  for (const f of recentRollouts(dir)) {
    const line = tail(f).split('\n').reverse().find((l) => l.includes('"rate_limits"') && l.includes('"credits"'))
    if (!line) continue
    try {
      const o = obj(JSON.parse(line)), p = obj(o.payload), c = obj(obj(p.rate_limits ?? obj(p.info).rate_limits ?? o.rate_limits).credits)
      const at = typeof o.timestamp === 'string' ? Date.parse(o.timestamp) || 0 : 0
      return { has: c.has_credits === true || c.unlimited === true ? true : c.has_credits === false && c.unlimited === false ? false : undefined, at }
    } catch { /* 잘린 줄 */ }
  }
  return undefined
}

function recentRollouts(dir: string): string[] {
  const root = path.join(dir, 'sessions')
  const desc = (d: string) => { try { return fs.readdirSync(d).sort().reverse() } catch { return [] } }
  const files: string[] = []
  for (const y of desc(root)) for (const m of desc(path.join(root, y))) for (const d of desc(path.join(root, y, m))) {
    for (const f of desc(path.join(root, y, m, d))) if (ROLLOUT.test(f)) files.push(path.join(root, y, m, d, f))
    if (files.length >= 5) break
  }
  return files.map((f) => { try { return { f, t: fs.statSync(f).mtimeMs } } catch { return { f, t: 0 } } }).sort((a, b) => b.t - a.t).slice(0, 5).map((x) => x.f)
}

/** rollout 파일: 그대로(.jsonl) 또는 zstd로 줄인 것(.jsonl.zst) */
const ROLLOUT = /\.jsonl(\.zst)?$/

/** 파일 끝 max 바이트의 글. .zst는 풀어서 끝을 (Node 22.15 전에는 zstd가 없어 건너뛴다) */
function tail(f: string, max = 512 * 1024): string {
  if (f.endsWith('.zst')) {
    if (typeof zlib.zstdDecompressSync !== 'function') return ''
    try { const raw = zlib.zstdDecompressSync(fs.readFileSync(f)); return raw.subarray(Math.max(0, raw.length - max)).toString('utf8') } catch { return '' }
  }
  try {
    const fd = fs.openSync(f, 'r')
    try {
      const size = fs.fstatSync(fd).size
      const buf = Buffer.alloc(Math.min(size, max))
      fs.readSync(fd, buf, 0, buf.length, size - buf.length)
      return buf.toString('utf8')
    } finally { fs.closeSync(fd) }
  } catch { return '' }
}

/** rollout 글에서 마지막 rate_limits (시험에서도 쓴다) */
export function lastRateLimits(text: string): Limits | undefined {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i]!.includes('"rate_limits"')) continue
    let v: unknown
    try { v = JSON.parse(lines[i]!) } catch { continue }
    const o = obj(v), p = obj(o.payload)
    const rl = obj(p.rate_limits ?? obj(p.info).rate_limits ?? o.rate_limits)
    const at = typeof o.timestamp === 'string' && !Number.isNaN(Date.parse(o.timestamp)) ? o.timestamp : new Date().toISOString()
    const out: Limits = { at }
    for (const [name, w] of [['primary', rl.primary], ['secondary', rl.secondary]] as const) {
      const y = obj(w); const used = num(y.used_percent)
      if (used === undefined) continue
      const minutes = num(y.window_minutes)
      const reset = num(y.resets_at) ?? (num(y.resets_in_seconds) !== undefined ? Date.parse(at) / 1000 + num(y.resets_in_seconds)! : undefined)
      const slot = minutes !== undefined ? (minutes <= 600 ? 'five' : 'week') : name === 'primary' ? 'five' : 'week'
      out[slot] = { used: pct(used), ...(reset !== undefined && { resetsAt: iso(reset) }) }
    }
    if (out.five || out.week) return out
  }
  return undefined
}

/** 다시 찬 창은 0으로 (적은 뒤 시간이 지나 이미 넘어간 창) */
export function fresh(l: Limits | undefined, now = Date.now()): Limits | undefined {
  if (!l) return undefined
  const f = (w: LimitWindow | undefined) => (w?.resetsAt && Date.parse(w.resetsAt) <= now ? { used: 0 } : w)
  const five = f(l.five), week = f(l.week)
  return { ...(five && { five }), ...(week && { week }), at: l.at }
}
