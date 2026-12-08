/**
 * 앱 다시 켜기를 미룬 까닭과 다시 켠 때를 서비스 로그(pnpm service:logs)에 남긴다 (12/5 사용자 결정).
 * 12/4에 서버 맥이 새 버전을 받아 두고 9시간 반 동안 다시 켜지 않았는데, 남은 것이 없어 까닭을 찾지 못했다.
 *
 * 미룸은 같은 곳(source: 서버의 자동 업데이트 · 화면의 쉴 때 다시 시작)에서 까닭이 바뀔 때만 한 줄 적는다: 몇 분마다 같은 줄이 쌓이지 않는다.
 * 다시 시작 · 기다림의 시작과 끝 같은 일은 그때마다 적는다. 서비스 로그에는 시각이 없어 줄마다 붙인다.
 */
export type RestartSource = 'auto' | 'screen'

export interface RestartLog {
  /** 새 버전이 준비됐는데 다시 켜지 않았다. 같은 source의 앞 까닭과 같으면 적지 않는다 */
  deferred(source: RestartSource, reason: string): void
  /** 한 번 있는 일 (다시 시작 · 기다림 시작 · 기다림 끝 · 다시 시작 실패) */
  event(message: string): void
  /** 미룰 것이 없어졌다 (새 버전이 없음 · 다시 시작함): 다음 미룸은 까닭이 같아도 다시 적는다 */
  clear(): void
}

const pad = (n: number) => String(n).padStart(2, '0')
/** 맥의 시간대로 「2026-12-04 13:05:09」 */
export const stamp = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

export function restartLog(log: (line: string) => void = console.log, now: () => Date = () => new Date()): RestartLog {
  const last = new Map<RestartSource, string>()
  const line = (message: string) => log(`${stamp(now())} app restart: ${message}`)
  return {
    deferred(source, reason) {
      if (last.get(source) === reason) return
      last.set(source, reason)
      line(`미룸 (${source === 'auto' ? '자동 업데이트' : '화면'}) — ${reason}`)
    },
    event(message) { line(message) },
    clear() { last.clear() },
  }
}
