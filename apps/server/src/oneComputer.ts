/**
 * 앱이 저절로 여는 일을 한 컴퓨터만 하게 한다 (12/27 사용자 「한 컴퓨터가 맡으면 다른 컴퓨터의 에이전트는 맡으면 안 된다」).
 * 같은 개인 저장소를 쓰는 컴퓨터는 저마다 앱을 돌려, 같은 때에 같은 일을 보고 대화를 하나씩 열었다.
 * 맡음은 피드백과 같은 파일에 같은 꼴로 적는다 (feedbackClaims.ts, 개인 저장소의 feedback/handoff.yaml). 키만 일마다 다르다.
 *
 * 맡기는 두 차례에 한다: 적어 올리고(wait), SETTLE_MS가 지난 다음 차례에 다시 받아 이 컴퓨터가 남았을 때만 시작한다(mine).
 * 합칠 때는 먼저 올린 쪽이 남는다 (feedbackMerge.ts, 12/27). 옛 버전의 앱은 적은 때가 이른 쪽을 남기므로,
 * 다른 컴퓨터가 옛 버전이면 올리자마자 시작할 때 둘 다 시작할 수 있다. 그래서 한 차례 기다린다.
 *
 * 맡은 컴퓨터가 꺼지면 CLAIM_TTL_MS 뒤 풀리고, 실패하면 release로 바로 푼다. 도는 동안에는 keep이 늘린다.
 * 서버로 정한 컴퓨터를 따로 보지 않는다: 서버가 꺼져도 다른 컴퓨터가 이어받는다.
 */
import { CLAIM_TTL_MS, isLiveClaim, readClaims, releaseClaims, writeClaim, type ClaimDeps } from './feedbackClaims.js'
import { publishFeedback } from './feedbackPublish.js'

/** 적어 올린 뒤 이만큼 지나야 남은 쪽을 믿는다: 함께 적은 다른 컴퓨터의 올리기가 끝날 사이 */
export const SETTLE_MS = 30_000

/** mine = 이 컴퓨터가 시작한다, wait = 적었으니 다음 차례에 다시 본다, other = 다른 컴퓨터가 맡았다, offline = 받거나 올리지 못해 누가 맡았는지 모른다 */
export type Taken = 'mine' | 'wait' | 'other' | 'offline'
export interface OneComputer {
  /** 저절로 시작하기 전에 부른다 */
  take(key: string): Promise<Taken>
  /** 도는 동안 부른다: 맡음이 없거나 반이 지났으면 다시 적는다. 다른 컴퓨터가 맡았으면 그대로 둔다 */
  keep(key: string): Promise<void>
  /** 실패했다: 다른 컴퓨터가 바로 이어받게 푼다. 다른 컴퓨터의 맡음은 건드리지 않는다 */
  release(key: string): Promise<void>
}

/** publish를 주지 않으면 피드백 폴더를 올린다 (맡음의 파일이 거기 있다) */
export function oneComputer(deps: Omit<ClaimDeps, 'publish'> & Partial<Pick<ClaimDeps, 'publish'>>, now: () => number = Date.now): OneComputer {
  const d: ClaimDeps = { publish: () => publishFeedback(deps.dir), ...deps }
  /** 이 앱이 켜진 뒤 적어 올린 맡음. 여기 없는 이 컴퓨터의 맡음은 올라갔는지 모른다 (올리기 전에 앱이 멈췄을 수 있다) */
  const sent = new Set<string>()
  const live = (key: string) => { const c = readClaims(d.dir)[key]; return isLiveClaim(c, 0, now()) ? c : undefined }
  const age = (at: string) => now() - Date.parse(at)
  const publish = async (key: string): Promise<boolean> => {
    try { await d.publish(); return true } catch (e) {
      console.warn(`맡음을 올리지 못했습니다 (${key}): ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }
  const write = async (key: string): Promise<boolean> => {
    writeClaim(d.dir, key, d.machine, new Date(now())); sent.delete(key)
    if (!await publish(key)) return false
    sent.add(key); return true
  }
  /** 지운 것도 바로 올린다: 올리기가 안 돼도 커밋은 되어, 고친 채 남은 파일이 다음 받기를 막지 않는다 */
  const drop = async (key: string): Promise<void> => {
    sent.delete(key)
    if (releaseClaims(d.dir, [key], d.machine)) await publish(key)
  }
  const pulled = async (key: string): Promise<boolean> => {
    const ok = (await d.pull()).ok
    if (!ok) console.warn(`개인 저장소를 받지 못해 누가 맡았는지 모릅니다 (${key})`)
    return ok
  }
  return {
    async take(key) {
      // 올렸는지 모르는 맡음은 지우고 새로 적는다: 옛 시각의 맡음을 믿고 기다림 없이 시작하지 않는다
      if (live(key)?.machine === d.machine && !sent.has(key)) await drop(key)
      if (!await pulled(key)) return 'offline'
      const had = live(key)
      if (had) return had.machine !== d.machine ? 'other' : age(had.at) < SETTLE_MS ? 'wait' : 'mine'
      if (await write(key)) return 'wait'
      await drop(key)
      return 'offline'
    },
    async keep(key) {
      const mine = () => live(key)?.machine === d.machine
      const enough = () => { const c = live(key); return !!c && (c.machine !== d.machine || (sent.has(key) && age(c.at) < CLAIM_TTL_MS / 2)) }
      if (enough()) return
      // 이 컴퓨터의 맡음이면 받지 않고 다시 적는다: 올리기가 GitHub의 것과 합친다
      if (!mine() && (!await pulled(key) || enough())) return
      await write(key)
    },
    release: drop,
  }
}
