/**
 * 예시 앱 (확장 app-view 4/4): 예시 자료만 든 임시 앱. 에이전트가 저장 · 승인 · 삭제까지 눌러 본다.
 * - 지금 도는 서버와 같은 코드를 예제 모드(RW_SANDBOX)로 한 번 더 띄운다 (켜는 법만 다르다: exampleArgs). 자료는 그때 만든 임시 폴더에만 있고, 닫으면 함께 지운다.
 * - 예제 모드만 믿지 않는다. 예제 모드에도 막지 않은 길(터미널, 폴더 고르기, 모르는 논문 주소 받기)이 있다. 그래서 맥의 격리(sandbox-exec)로 감싼다:
 *   쓰기는 임시 폴더만, 읽기는 앱의 코드와 임시 폴더만(홈 · 연구 저장소 · 앱 설정 · 열쇠는 닫는다), 나가는 연결은 없고, 띄우는 프로그램은 node와 git뿐이다.
 * - 도는 앱의 열쇠도, 환경 변수도 물려주지 않는다. 그래서 진짜 앱에 닿지 못한다.
 * - 격리를 걸 수 없는 컴퓨터에서는 띄우지 않는다.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ownChild, stopChildSurely } from '../../childStop.js'
import { gitHere } from '../../gitBox.js'
import { t } from '../../i18n.js'
import { texProfile } from '../../texBox.js'
import { WorkbenchError } from '../../workbench.js'
import type { Door } from './door.js'

/** 켜지기를 기다리는 시간 */
const START_MS = 30_000
/** 지금 도는 앱의 뿌리 폴더: server.ts와 같이 서버 파일에서 세 층 위 (소스는 apps/server/src, 묶음은 apps/server/dist) */
export const runningRoot = (script = process.argv[1]): string => path.resolve(path.dirname(script ?? ''), '../../..')
/** 서버를 켜는 node의 인자. 도는 앱처럼 tsx로 켜지 않는다: tsx가 띄우는 esbuild를 격리가 막는다 (exampleLoader.mjs) */
export const exampleArgs = (root: string): string[] => ['--import', pathToFileURL(path.join(root, 'apps/server/src/plugins/app-view/exampleLoader.mjs')).href, path.join(root, 'apps/server/src/server.ts')]
const q= (p: string) => `"${p.replace(/[\\"]/g, '\\$&')}"`
const real = (p: string) => fs.realpathSync(p)

/** 격리 규칙 글. root = 앱의 코드, dir = 임시 폴더, port = 이 예시 앱이 듣는 포트 */
export function exampleProfile(o: { root: string; dir: string; port: number; node: string; git: { git: string; dir: string }; configDir: string }): string {
  return [
    // 읽기: TeX의 격리와 같은 규칙 (홈 · 다른 디스크 · 임시 폴더를 닫고 준 곳만 연다)
    texProfile([o.root, o.dir], [path.dirname(path.dirname(o.node)), o.git.dir], o.configDir),
    '(deny file-write*)', `(allow file-write* (subpath ${q(o.dir)}) (literal "/dev/null"))`,
    '(deny network*)', `(allow network-bind (local ip "localhost:${o.port}"))`, `(allow network-inbound (local ip "localhost:${o.port}"))`,
    '(deny process-exec*)', `(allow process-exec* (literal ${q(o.node)}) (literal ${q(o.git.git)}) (subpath ${q(o.git.dir)}))`,
    // 다른 앱을 부리기 · 열기, 키체인, 격리 밖의 프로세스 멈추기
    '(deny appleevent-send)', '(deny lsopen)', '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc"))',
    '(deny signal)', '(allow signal (target same-sandbox))',
  ].join('\n')
}

/** 물려주는 환경 변수는 여기 적은 것뿐이다 */
export function exampleEnv(o: { dir: string; port: number; node: string; git: string; env?: NodeJS.ProcessEnv }): NodeJS.ProcessEnv {
  const env = o.env ?? process.env
  return {
    PATH: [path.dirname(o.node), path.dirname(o.git), '/usr/bin', '/bin'].join(path.delimiter), HOME: path.join(o.dir, 'home'), TMPDIR: path.join(o.dir, 'tmp'),
    ...(env.LANG && { LANG: env.LANG }), ...(env.NODE_PATH && { NODE_PATH: env.NODE_PATH }),
    RW_SANDBOX: '1', RW_SANDBOX_DIR: path.join(o.dir, 'data'), RW_STATIC: '1', RW_PORT: String(o.port), RW_EXIT_WITH_PARENT: '1', CHOKIDAR_USEPOLLING: '1',
    // 이미 격리 안이라는 표시: 그 안에서 TeX 같은 것을 또 감싸지 않는다 (texBox.ts)
    SANDBOX_RUNTIME: '1',
  }
}

const freePort = () => new Promise<number>((ok, no) => {
  const s = net.createServer().once('error', no)
  s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => (a && typeof a === 'object' ? ok(a.port) : no(new Error('no port')))) })
})

export interface ExampleOptions {
  root: string; configDir: string
  /** node 뒤의 인자. 시험만 바꾼다 */
  args?: readonly string[]
  /** 시험이 이미 격리 안에서 돌 때만 false (격리는 겹쳐 걸 수 없다) */
  wall?: boolean
}

/** 예시 앱을 띄우고 켜지기를 기다린다. 화면을 여는 크롬은 이 포트에만 닿는다 (chrome.ts) */
export async function openExample(o: ExampleOptions): Promise<Door> {
  const wall = o.wall ?? true
  if (wall && (process.platform !== 'darwin' || process.env.SANDBOX_RUNTIME === '1' || !fs.existsSync('/usr/bin/sandbox-exec'))) throw new WorkbenchError(503, t('예시 앱은 맥의 격리 안에서만 띄웁니다. 이 컴퓨터에서는 띄울 수 없습니다', 'The example app only runs inside the macOS sandbox, which is not available here'))
  if (!fs.existsSync(path.join(o.root, 'fixtures/sample-research'))) throw new WorkbenchError(503, t('내려받은 앱에는 예시 자료가 들어 있지 않아 예시 앱을 띄울 수 없습니다', 'The downloaded app has no example data, so the example app cannot start'))
  const dir = real(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-example-')))
  // 방금 만든 임시 폴더만 지운다
  const wipe = () => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => { /* 남으면 시스템이 임시 폴더를 치울 때 지워진다 */ })
  try {
    for (const d of ['home', 'tmp']) fs.mkdirSync(path.join(dir, d))
    const port = await freePort(), node = real(process.execPath), git = gitHere(), root = real(o.root)
    const args = [node, ...(o.args ?? exampleArgs(root))]
    const [file, ...rest] = wall ? ['/usr/bin/sandbox-exec', '-p', exampleProfile({ root, dir, port, node, git, configDir: o.configDir }), ...args] : args
    let said = ''
    const proc = ownChild(spawn(file!, rest, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], env: exampleEnv({ dir, port, node, git: git.git }) }))
    for (const out of [proc.stdout, proc.stderr]) out?.on('data', (d) => { said = (said + String(d)).slice(-2000) })
    let over = false
    const gone = new Promise<void>((ok) => { const end = () => { over = true; ok() }; proc.once('exit', end); proc.once('error', end) })
    const close = async () => { if (!over) stopChildSurely(proc, 2000); await Promise.race([gone, new Promise((ok) => setTimeout(ok, 5000).unref())]); await wipe() }
    const url = `http://127.0.0.1:${port}`, until = Date.now() + START_MS
    while (!over && Date.now() < until) {
      if (await fetch(`${url}/api/researches`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false)) return { url, token: '', close }
      await new Promise((ok) => setTimeout(ok, 150))
    }
    await close()
    console.warn(`예시 앱이 켜지지 않았습니다: ${said.trim().slice(-800)}`)
    throw new WorkbenchError(503, t('예시 앱이 켜지지 않았습니다', 'The example app did not start'))
  } catch (e) { await wipe(); throw e }
}
