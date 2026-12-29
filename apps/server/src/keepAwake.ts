// 다른 기기가 이 맥의 앱을 쓰는 동안 맥이 저절로 잠자지 않게 한다 (12/29 사용자 요청 「서버컴퓨터의 앱 화면이 꺼져도 외부에서 … 작업할 수 있도록」).
// 앱 창을 닫거나 화면이 꺼지거나 잠겨도 서버(launchd 서비스)는 돈다. 그러나 맥이 잠자면 서버도, 에이전트도, Tailscale도 멈춘다.
// - 이 맥을 서버로 정했거나 폰에서 보기를 켰을 때만. 둘 다 끄거나 설정의 「전원에 연결되어 있으면 잠자지 않기」를 끄면 1분 안에 놓는다.
// - caffeinate -s: 전원에 이어져 있을 때만 듣는다(caffeinate(8)). 배터리로 쓰는 맥북은 전처럼 잠잔다. 화면은 전처럼 꺼진다(-d를 주지 않는다).
// - -w <이 서버의 pid>: 서버가 갑자기 꺼져도 caffeinate가 남지 않는다.
// 사용자가 메뉴에서 고른 잠자기와 맥북 덮개를 닫는 것은 막지 못할 수 있다.
import { spawn, type ChildProcess } from 'node:child_process'
import { stopChild } from './childStop.js'

export interface Awake {
  /** 지금 필요한지 다시 보고, 켜거나 끈다 */
  check(): void
  stop(): void
}

const caffeinate = (): ChildProcess => spawn('/usr/bin/caffeinate', ['-s', '-w', String(process.pid)], { stdio: 'ignore' })

/** needed = 다른 기기가 이 맥의 앱을 쓰게 해 두었는가 */
export function keepAwake(needed: () => boolean, start: () => ChildProcess = caffeinate): Awake {
  let proc: ChildProcess | undefined
  const stop = (): void => { const p = proc; proc = undefined; if (p) stopChild(p) }
  return {
    check() {
      if (!needed()) { stop(); return }
      if (proc) return
      const p = start()
      proc = p
      // 끝났거나 띄우지 못했으면 다음에 볼 때 다시 띄운다
      const gone = (): void => { if (proc === p) proc = undefined }
      p.once('exit', gone)
      p.once('error', gone)
    },
    stop,
  }
}
