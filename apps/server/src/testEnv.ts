// 이 환경에서 돌릴 수 없는 시험을 가려낸다 (12/22 점검: 에이전트의 명령 샌드박스 안에서 pnpm test가 늘 11개 실패해, 진짜 실패와 가릴 수 없었다).
// 이름이나 환경 변수로 짐작하지 않고 그 기능을 한 번 써 본다. CI에서는 건너뛰지 않는다: 막혔으면 시험이 실패해야 안다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const skipped = (what: string, why: string): false => {
  console.warn(`건너뜀: 이 환경은 ${what}을(를) 막습니다 (${why}). 샌드박스 밖이나 CI에서 돌려야 확인됩니다.`)
  return false
}

/** 폴더 감시(fs.watch)를 쓸 수 있는가. 맥 샌드박스는 EMFILE로 막는다 */
export async function canWatch(): Promise<boolean> {
  if (process.env.CI) return true
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-can-watch-'))
  let watcher: fs.FSWatcher | undefined
  try {
    const err = await new Promise<string>((res) => {
      watcher = fs.watch(dir, () => {})
      watcher.on('error', (e: NodeJS.ErrnoException) => res(e.code ?? e.message))
      setTimeout(() => res(''), 300)
    })
    return err ? skipped('파일 감시', err) : true
  } catch (e) {
    return skipped('파일 감시', (e as NodeJS.ErrnoException).code ?? String(e))
  } finally {
    watcher?.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** 가상 터미널(pty)을 열 수 있는가. 윈도우는 시험이 따로 건너뛴다 */
export async function canPty(): Promise<boolean> {
  if (process.env.CI || process.platform === 'win32') return true
  try {
    const pty = await import('@lydell/node-pty')
    pty.spawn('/bin/sh', ['-c', 'exit 0'], {}).kill()
    return true
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e)
    // 막힌 것만 건너뛴다. 모듈을 못 여는 것 같은 다른 오류는 시험이 드러내게 둔다
    return /not permitted|EPERM|EACCES/i.test(why) ? skipped('가상 터미널', why) : true
  }
}
