// 저절로 여는 검수의 한 차례 (10분마다). 같은 개인 저장소를 쓰는 컴퓨터 가운데 하나만 연다 (12/27 피드백 「피드백 › 검수」:
// 서버를 정하지 않으면 앱을 켠 컴퓨터마다 검수를 따로 열었다). 맡음은 oneComputer.ts, 다른 컴퓨터의 검수는 함께 쓰는 판정 파일에서 읽는다
import type { OneComputer } from '../../oneComputer.js'
import type { ScreenRun } from './screen.js'

/** 맡음의 키. 검수는 기다리는 보고를 모두 보므로 하나다 */
export const SCREEN_CLAIM = '에이전트 제안 검수'

const made = (r: ScreenRun) => Date.parse(r.created)

/** 이 컴퓨터의 검수에, 다른 컴퓨터가 판정을 남긴 검수를 더한다. 판정을 하나도 남기지 못한 다른 컴퓨터의 검수는 알 수 없다 */
export function withOthers(local: ScreenRun[], screenings: { chat: string; at: string; byUser: boolean }[]): ScreenRun[] {
  const here = new Set(local.map((r) => r.id))
  return [...local, ...screenings.filter((s) => !here.has(s.chat)).map((s) => ({ id: s.chat, state: 'idle', created: s.at, live: false, byUser: s.byUser }))]
}

export interface Round {
  /** 이 컴퓨터의 검수 대화들 */
  runs: () => ScreenRun[]
  /** 지금 저절로 열 조건이 맞나 (부를 때마다 파일을 새로 읽는다) */
  due: () => boolean
  /** 조건을 다시 보고 연다 */
  open: () => unknown
  /** 없으면 이 컴퓨터만 쓰는 것으로 본다 */
  claims?: OneComputer | undefined
}

/**
 * 맡기는 두 차례에 걸친다: 적어 올리고, 다음 차례에 받아 이 컴퓨터가 남았으면 연다. take가 새 판정을 받아 오므로 open은 조건을 다시 본다.
 * 도는 동안에는 맡음을 늘리고(「지금 검수」로 연 것도), 끝나도 풀지 않는다: 판정이 다른 컴퓨터에 닿기 전에 또 열지 않게.
 * 오류로 끝났으면 풀어 다른 컴퓨터가 이어받게 한다 (이 컴퓨터는 1시간 쉰다)
 */
export async function screenRound(d: Round): Promise<void> {
  const runs = d.runs()
  if (runs.some((r) => r.live)) { await d.claims?.keep(SCREEN_CLAIM); return }
  if (!d.due()) {
    const last = [...runs].sort((a, b) => made(b) - made(a))[0]
    if (last?.state === 'error') await d.claims?.release(SCREEN_CLAIM)
    return
  }
  if (d.claims && await d.claims.take(SCREEN_CLAIM) !== 'mine') return
  d.open()
  await d.claims?.keep(SCREEN_CLAIM)
}
