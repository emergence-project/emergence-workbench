// 막힘 알림 (12/1 사용자 결정 「막힘 알림을 먼저」, 공개 이슈 #880): 자동 업데이트가 받을 것이 있는데 막힌 채로 오래 있으면
// 알림 종의 답할 것 한 줄이 된다. 언제부터인지와 알릴 만큼 지났는지는 서버가 센다(apps/server/src/appUpdateStuck.ts, 3시간).
// 이 파일은 그 줄의 글만 만든다(순수 함수: 테스트에서 부른다). 알리기만 하고, 파일을 옮기거나 되돌리는 것은 사용자가 한다.
import type { AppStatus } from './api'
import { plural, t } from './i18n'

type Stuck = Pick<AppStatus, 'blocked' | 'blockedBy' | 'blockedSince' | 'blockedLong'>

/** 얼마나 됐는지: 하루가 안 되면 시간, 넘으면 날 */
export function stuckFor(since: string, now = Date.now()): string {
  const hours = Math.max(0, Math.floor((now - Date.parse(since)) / 3600_000))
  const days = Math.floor(hours / 24)
  return days >= 1 ? t(`${days}일째`, `for ${plural(days, 'day')}`) : t(`${hours}시간째`, `for ${plural(hours, 'hour')}`)
}

/** 무엇이 막는지 한 구절: 파일 이름(폴더는 빼고, 온 경로는 설정에 보인다) 둘과 「외 n개」. 파일이 아닌 까닭이면 서버의 문장 그대로 */
export function stuckWhy(s: Stuck, first = 2): string {
  const by = s.blockedBy
  if (!by?.files.length) return s.blocked ?? ''
  const shown = by.files.slice(0, first).map((f) => f.split('/').pop() || f)
  const rest = by.total - shown.length
  const names = `${shown.join(', ')}${rest > 0 ? t(` 외 ${rest}개`, ` and ${rest} more`) : ''}`
  return by.kind === 'edited' ? t(`고친 파일 ${names}`, `edited files: ${names}`) : t(`올리지 않은 커밋이 바꾼 파일 ${names}`, `files changed by unpushed commits: ${names}`)
}

export interface StuckUpdate {
  /** 처음 막힌 때 (알림의 열쇠와 시각) */
  since: string
  text: string
}

/** 알릴 막힘: 서버가 알릴 만큼 지났다고 한 것만. 풀리면 서버가 때를 지워 줄도 사라진다 */
export function stuckUpdate(s: AppStatus | null, now = Date.now()): StuckUpdate | null {
  if (!s?.blockedLong || !s.blockedSince || !s.blocked || s.behind <= 0) return null
  const dur = stuckFor(s.blockedSince, now)
  return { since: s.blockedSince, text: t(`자동 업데이트가 ${dur} 멈춰 있습니다 · ${stuckWhy(s)}`, `Automatic updates have been stopped ${dur} · ${stuckWhy(s)}`) }
}

/** 설정 › 앱 기본정보의 한 줄: 「2일째 받지 못하고 있습니다 (11/29 09:10부터)」. 세는 중이면 알리기 전에도 보인다 */
export function stuckSinceLine(s: Stuck, now = Date.now()): string | null {
  if (!s.blockedSince) return null
  const d = new Date(s.blockedSince)
  if (Number.isNaN(d.getTime())) return null
  const at = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return t(`${stuckFor(s.blockedSince, now)} 받지 못하고 있습니다 (${at}부터)`, `Not updated ${stuckFor(s.blockedSince, now)} (since ${at})`)
}
