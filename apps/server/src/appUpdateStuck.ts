import fs from 'node:fs'
import path from 'node:path'

/**
 * 자동 업데이트가 받을 것이 있는데 막힌 채로 오래 있으면 알린다 (12/1 사용자 결정 「막힘 알림을 먼저」, 공개 이슈 #880:
 * 한 맥에서 고친 파일 하나가 남아 이틀 동안 업데이트가 멈췄는데 서버 로그와 툴팁 · 설정의 한 줄뿐이라 아무도 몰랐다).
 *
 * 처음 막힌 때는 설정 폴더의 app-update-blocked.json에 둔다. 앱 저장소 폴더 안에 두면 그 파일이 또 업데이트를 막고,
 * 메모리에만 두면 앱이 다시 켜질 때마다 처음부터 세어 자주 다시 켜지는 맥에서는 영영 알리지 않는다.
 * 알리기만 한다: 파일을 옮기거나 지우거나 되돌리지 않는다.
 */
const FILE = 'app-update-blocked.json'

/** 막힌 채로 이만큼 지나면 사용자 차례 알림이 된다 (12/1 에이전트가 고른 값: 반나절 안에는 알리되, 잠깐 고치다 만 파일로는 울리지 않게) */
export const STUCK_NOTIFY_MS = 3 * 3600_000

export interface Stuck {
  /** 받을 것이 있는데 막힌 것을 처음 본 때 */
  since: string
  /** 알릴 만큼 지났는가 */
  long: boolean
}

function read(configDir: string): { root?: unknown; since?: unknown } | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(path.join(configDir, FILE), 'utf8'))
    return v && typeof v === 'object' ? v : null
  } catch { return null }
}

/**
 * 지금 상태를 적고, 막혀 있으면 언제부터인지 돌려준다. 받을 것이 없거나(behind 0) 막는 것이 없으면 적어 둔 때를 지운다: 다음에 막히면 새로 센다.
 * 다른 앱 폴더(root)의 것이거나 읽지 못하는 때 · 앞날의 때(시계가 바뀜)는 버리고 지금부터 센다.
 */
export function trackStuck(configDir: string, root: string, s: { behind: number; blocked: string | null }, now = Date.now()): Stuck | undefined {
  const file = path.join(configDir, FILE)
  if (!(s.behind > 0 && s.blocked)) {
    try { fs.rmSync(file, { force: true }) } catch { /* 지우지 못해도 아래에서 막힌 상태가 아니면 쓰지 않는다 */ }
    return undefined
  }
  const saved = read(configDir)
  const at = saved?.root === root && typeof saved.since === 'string' ? Date.parse(saved.since) : NaN
  if (Number.isFinite(at) && at <= now) return { since: new Date(at).toISOString(), long: now - at >= STUCK_NOTIFY_MS }
  const since = new Date(now).toISOString()
  try {
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(file, `${JSON.stringify({ root, since })}\n`)
  } catch { /* 설정 폴더에 못 쓰면 이 프로세스가 도는 동안에도 세지 못한다: 알림이 없을 뿐 업데이트는 그대로다 */ }
  return { since, long: false }
}
