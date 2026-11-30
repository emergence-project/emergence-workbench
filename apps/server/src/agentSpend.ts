// 콘솔 계정의 이번 달 추정 지출 (11/30 API 키 1단계, 시안 「정한 방향」: 「이번 달 추정 / 직접 적은 콘솔 한도」 막대).
// 개인 콘솔 계정은 남은 크레딧 · 이번 달 쓴 돈을 API로 읽을 길이 없어서(사용량 API는 조직 관리자 키), 대화 차례가 끝날 때마다 SDK가 주는 추정 비용을 계정 폴더마다 더해 둔다.
// - SDK의 total_cost_usd는 한 차례 값이 아니라 그 query()의 누적값이다(sdk.d.ts: 「each result carries the running total so far」).
//   이어 연(resume) 세션은 첫 결과에 앞 차례 값이 이미 들어 있고, 대화 중 /clear는 누적을 0으로 되돌린다.
//   그래서 세션마다 마지막 누적값을 기억해 늘어난 만큼만 더한다(줄었으면 /clear 뒤라 새 값 전체가 늘어난 몫).
//   이어 연 세션(parent = 이어 연 세션 id)이 처음 보는 세션 id면(되돌리기는 새 id로 가른다) 앞 세션의 마지막 누적값에서 늘어난 만큼,
//   앞 값도 모르면(이 기록 전부터 있던 대화 · 기록을 잃음) 그 값을 기준으로만 적고 더하지 않는다: 앞 대화 전체를 한 번에 더하지 않게 (검토 11/30).
// - 세션의 마지막 누적값은 계정과 상관없이 한 곳에 둔다: 대화를 다른 계정으로 옮기면(claudeAccounts.ts carry) 세션의 누적값도 따라오는데,
//   새 계정에 앞 계정에서 쓴 몫까지 더하지 않게.
// - 달(이 컴퓨터 시간대)이 바뀌면 그 달 합은 0부터. 세션의 마지막 누적값은 남긴다(달을 넘긴 대화가 지난달 몫을 다시 더하지 않게).
// - 설정 폴더 agent-spend.json. 정확한 값은 콘솔의 Cost 화면이고, 여기는 추정이다.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

interface Store { dirs: Record<string, { month: string; usd: number }>; sessions: Record<string, number> }

/** 기억하는 세션 수. 넘으면 오래 적은 것부터 버린다 */
const MAX_SESSIONS = 2000

let file: string | undefined
let saved: Store | undefined

/** 적어 둘 파일 (앱 서버가 시작할 때). 없으면 앱이 도는 동안만 기억한다 */
export function setSpendFile(f: string | undefined): void { file = f; saved = undefined }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)

function load(): Store {
  if (saved) return saved
  let v: unknown
  try { v = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : {} } catch { v = {} }
  const o = obj(v)
  saved = { dirs: {}, sessions: {} }
  for (const [k, x] of Object.entries(obj(o.dirs))) {
    const d = obj(x); const usd = num(d.usd)
    if (typeof d.month === 'string' && usd !== undefined) saved.dirs[k] = { month: d.month, usd }
  }
  for (const [sid, n] of Object.entries(obj(o.sessions))) { const c = num(n); if (c !== undefined) saved.sessions[sid] = c }
  return saved
}

const keyOf = (dir: string | undefined) => path.resolve(dir || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))
/** 이 컴퓨터 시간대의 달: 2026-11 */
export const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

/**
 * 대화 한 차례의 결과(그 세션의 누적 추정 비용)를 그 계정 폴더(dir, 없으면 이 컴퓨터)의 이번 달 합에 더하고, 더한 몫(이 차례의 추정 비용)을 돌려준다.
 * parent = 이 query()가 이어 연 세션 id (새 대화면 없음). 적지 못하면 undefined
 */
export function noteClaudeSpend(dir: string | undefined, sessionId: string | undefined, total: unknown, now = new Date(), parent?: string): number | undefined {
  const cost = num(total)
  if (!sessionId || cost === undefined) return undefined
  const store = load()
  const last = store.sessions[sessionId] ?? (parent === undefined ? undefined : store.sessions[parent])
  const add = last === undefined ? (parent === undefined ? cost : 0) : cost < last ? cost : cost - last
  // 다시 적어 맨 뒤로 (오래된 것부터 버리게)
  delete store.sessions[sessionId]
  store.sessions[sessionId] = cost
  const ids = Object.keys(store.sessions)
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_SESSIONS))) delete store.sessions[id]
  const k = keyOf(dir)
  const month = monthOf(now)
  const d = store.dirs[k]?.month === month ? store.dirs[k]! : { month, usd: 0 }
  store.dirs[k] = { month, usd: Math.round((d.usd + add) * 1e6) / 1e6 }
  if (file) {
    // 옆 파일에 다 쓴 뒤 바꿔 넣는다: 쓰다 끊겨도 반쪽 파일이 남지 않게 (검토 11/30)
    const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`)
      fs.renameSync(tmp, file)
    } catch { try { fs.rmSync(tmp, { force: true }) } catch { /* 없음 */ } }
  }
  return Math.round(add * 1e6) / 1e6
}

/** 그 계정 폴더의 이번 달 추정 지출 (달러). 이번 달에 적은 것이 없으면 0 */
export function claudeSpend(dir: string | undefined, now = new Date()): { month: string; usd: number } {
  const month = monthOf(now)
  const d = load().dirs[keyOf(dir)]
  return { month, usd: d && d.month === month ? d.usd : 0 }
}
