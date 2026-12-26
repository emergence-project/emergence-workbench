// 내려받는 앱이 켠 서버는 앱과 함께 끝난다 (12/16, v0.4.0 점검표: 종료 신호로 앱을 끝내면 서버가 남았다)
// 앱(desktop/src-tauri/src/main.rs start_bundled)이 이 서버의 표준 입력 파이프를 쥐고 있다. 앱이 어떻게 끝나든(종료 · 종료 신호 · 강제 종료 · 충돌)
// 운영체제가 그 파이프를 닫으므로 표준 입력이 끝나고, 서버도 스스로 끝난다. 앱이 켜지 않은 서버(서비스 · 개발)는 이 연결을 켜지 않는다

/** Calls stop once when the parent's end of this pipe closes (end, close or error) */
export function exitWithParent(stdin: NodeJS.ReadableStream, stop: () => void): void {
  let done = false
  const gone = (): void => {
    if (done) return
    done = true
    stop()
  }
  stdin.on('end', gone)
  stdin.on('close', gone)
  stdin.on('error', gone)
  // The parent never writes; reading keeps the stream flowing so 'end' fires when the pipe closes
  stdin.on('data', () => undefined)
  stdin.resume()
}

/** Calls stop once on the first SIGTERM or SIGINT. Later signals are ignored: pnpm and tsx pass the same signal on again, and stop has its own time limit */
export function exitOnSignal(from: NodeJS.EventEmitter, stop: () => void): void {
  let done = false
  for (const name of ['SIGTERM', 'SIGINT']) from.on(name, () => {
    if (done) return
    done = true
    stop()
  })
}
