/**
 * 앱 고치기 대화의 OS 격리를 켜는 스위치 하나 (명세 58 PR 4). 설정 폴더의 파일 `app-box`가 있으면 켠 것이다.
 * 켜기는 설정 화면의 「격리 켜기」(routes/appBox.ts, 명세 134)나 `pnpm app:box on`, 끄기는 `pnpm app:box off`다 (scripts/service.sh).
 * 스위치는 둘을 함께 켠다: 앱에 온 요청에 열쇠를 요구하기(appKey.ts)와, 앱 고치기 대화를 격리에 넣기(agentSandbox.ts).
 * 격리 안의 명령은 이 컴퓨터의 포트에 접속할 수 있다(시험 · 화면 그림). 앱이 열쇠를 요구하지 않으면 앱에 시켜 격리 밖의 일을 할 수 있으므로, 하나만 켜지 않는다.
 * - 파일은 에이전트가 읽지도 쓰지도 못하는 설정 폴더에 둔다. 있는데 읽지 못하면 앱이 켜지지 않는다 (꺼진 것으로 보지 않는다).
 * - 앱이 켜질 때 한 번 읽는다: 바꾸면 앱을 다시 켜야 듣는다.
 * - 켠 뒤 처음 켜질 때 앱 열쇠를 새로 만든다: 나눠 주기만 하던 동안에는 이 컴퓨터의 어느 프로그램이나 열쇠를 받아 둘 수 있었다.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isClone } from './appClone.js'

const FILE = 'app-box'
const KEYED = 'keyed'

/** 스위치를 켰는가 */
export const appBoxAsked = (configDir: string): boolean => fs.lstatSync(path.join(configDir, FILE), { throwIfNoEntry: false }) !== undefined

/** 켠 뒤 처음이면 옛 열쇠를 지운다. 새 열쇠는 ensureServerKey(appKey.ts)가 만든다. 지우지 못하면 던진다: 옛 열쇠로 요구하기를 시작하지 않는다 */
export function freshKeyForBox(configDir: string): boolean {
  const file = path.join(configDir, FILE)
  if (!appBoxAsked(configDir) || fs.readFileSync(file, 'utf8').trim() === KEYED) return false
  fs.rmSync(path.join(configDir, 'app-key'), { force: true })
  fs.writeFileSync(file, `${KEYED}\n`, { mode: 0o600 })
  return true
}

/** 화면에서 켜기: `pnpm app:box on`과 같은 파일을 적는다. 도는 서버는 꺼진 채 돌고, 격리와 열쇠 요구는 다시 켜질 때 함께 든다. 이미 있으면 던진다 */
export function askAppBox(configDir: string): void { fs.writeFileSync(path.join(configDir, FILE), 'new\n', { mode: 0o600, flag: 'wx' }) }
/** 켜지 못했을 때: 스위치를 지운다. 다시 켜기 전이라 열쇠는 그대로다 */
export function undoAppBox(configDir: string): void { fs.rmSync(path.join(configDir, FILE), { force: true }) }

/**
 * 앱을 다시 시작한다 (scripts/service.sh box apply): 응답이 나간 뒤 서비스를 다시 켜고, 열쇠를 요구하며 켜지면 이 컴퓨터의 브라우저를 앱과 잇는다.
 * 켜지지 않으면 그 스크립트가 스위치를 지우고 전처럼 켠다. failed는 이 서버가 아직 살아 있는데 그 일이 실패했을 때 부른다
 */
export function startAppBox(root: string, configDir: string, chrome: boolean, failed: () => void): void {
  const child = spawn('/bin/zsh', [path.join(root, 'scripts/service.sh'), 'box', 'apply', chrome ? '--chrome' : '--browser'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, RW_CONFIG_DIR: configDir } })
  child.on('error', failed)
  child.on('exit', (code) => { if (code !== 0) failed() })
  child.unref()
}

let on = false
/** 이 서버가 열쇠를 요구하기 시작한 뒤에만 켠다 (server.ts) */
export function setAppBox(v: boolean): void { on = v }
/** 앱 고치기 대화를 격리에 넣는가. 맥에서만: 리눅스의 격리에서는 시험하지 않았다 */
export const appBoxOn = (platform: NodeJS.Platform = process.platform): boolean => on && platform === 'darwin'
/** 이 작업 폴더의 대화가 격리 안에서 도는가 (agentSandbox.ts sandboxFor와 같은 조건). 서버는 이런 폴더의 스크립트를 격리 밖에서 돌리지 않는다 */
export const boxedClone = (dir: string, env: NodeJS.ProcessEnv = process.env): boolean => appBoxOn() && env.RW_AGENT_SANDBOX !== '0' && isClone(dir)
