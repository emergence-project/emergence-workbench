// 폴더의 파일 수와 크기를 작업 스레드에서 센다. 파일이 수십만 개여도 서버는 그동안 다른 요청에 답한다.
// 세는 코드는 글(COUNT)로 둔다: 내려받는 앱은 서버를 한 파일로 묶어, 옆에 둔 파일을 스레드로 띄우지 못한다 (scripts/bundle-app.mjs).
import { Worker } from 'node:worker_threads'

/** newest = 가장 나중에 고친 파일의 때 (ms, 파일이 없으면 0). 정리 목록이 그 사이 바뀌었는지 견준다 */
export interface Size { files: number; bytes: number; newest: number }
export interface Counting {
  /** 다 세면 끝난다. 멈추면(stop) 그대로 끝나고, 스레드가 죽으면 실패한다 */
  done: Promise<void>
  stop(): void
}

/**
 * 이름과 크기만 본다: 파일을 열지 않는다(계정 폴더에는 로그인 정보가 있다). 링크는 따라가지 않고 세지 않는다. 세는 사이 없어진 것과 읽지 못하는 폴더는 건너뛴다.
 * 크기는 파일 크기의 합이다. 디스크에서 함께 쓰는 몫(APFS clone)은 빼지 않는다
 */
const COUNT = `
const fs = require('node:fs'), path = require('node:path')
const { parentPort, workerData } = require('node:worker_threads')
for (const [key, targets] of workerData) {
  let files = 0, bytes = 0, newest = 0
  const left = [...targets]
  while (left.length) {
    const at = left.pop()
    try {
      const st = fs.lstatSync(at)
      if (st.isFile()) { files++; bytes += st.size; newest = Math.max(newest, st.mtimeMs) }
      else if (st.isDirectory()) for (const name of fs.readdirSync(at)) left.push(path.join(at, name))
    } catch {}
  }
  parentPort.postMessage([key, { files, bytes, newest }])
}
`

/** 묶음마다 차례로 세고, 하나를 다 셀 때마다 `counted`를 부른다 */
export function countFolders<K extends string>(groups: [K, string[]][], counted: (key: K, size: Size) => void): Counting {
  const worker = new Worker(COUNT, { eval: true, workerData: groups, execArgv: [] })
  worker.unref()
  const done = new Promise<void>((resolve, reject) => {
    worker.on('message', ([key, size]: [K, Size]) => counted(key, size))
    worker.once('error', reject)
    worker.once('exit', () => resolve())
  })
  return { done, stop: () => { void worker.terminate() } }
}
