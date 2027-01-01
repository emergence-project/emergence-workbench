// 이 컴퓨터에 깐 Claude Code를 최신으로 둔다 (12/22 사용자: 「앱 대화의 모델이 최신 업데이트에 맞게 자동 업데이트될 수 있게」).
// 대화의 모델 목록과 별칭(opus · sonnet)이 가리키는 모델은 대화를 돌리는 Claude Code의 버전이 정한다(agentRunner.ts modelLister).
// Claude Code는 터미널에서 열 때만 스스로 업데이트하므로, 앱으로만 쓰는 컴퓨터는 옛 버전에 멈춰 새 모델이 나오지 않았다.
// 새 버전은 다른 폴더에 깔리고 도는 대화는 쓰던 실행 파일을 그대로 쓴다. 다음에 여는 에이전트부터 새 버전이다.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ClaudeUpdated } from '@rw/core/contract/agentChats'
import { claudeEnv, claudeInUse, forgetClaudeVersion } from './ask.js'

export const CLAUDE_UPDATE_MS = 6 * 60 * 60_000
const TIMEOUT_MS = 10 * 60_000

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const readJson = (file: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return isObject(v) ? v : {}
  } catch { return {} }
}
const OFF = ['DISABLE_AUTOUPDATER', 'DISABLE_UPDATES']
const isOn = (v: unknown) => v !== undefined && !['', '0', 'false'].includes(String(v).toLowerCase())

/** 사용자가 Claude Code의 저절로 업데이트를 껐나 (환경 변수 · settings.json의 env · ~/.claude.json의 autoUpdates) */
export function claudeUpdatesOff(home: string, env: NodeJS.ProcessEnv): boolean {
  const set = readJson(path.join(home, '.claude', 'settings.json')).env
  const own = isObject(set) ? set : {}
  if (OFF.some((k) => isOn(env[k]) || isOn(own[k]))) return true
  // autoUpdatesProtectedForNative: 공식 설치로 옮길 때 Claude Code가 스스로 적은 false라, 끈 것으로 보지 않는다
  const c = readJson(path.join(home, '.claude.json'))
  return c.autoUpdates === false && c.autoUpdatesProtectedForNative !== true
}

/** 공식 설치 프로그램이 깐 claude만 (~/.local/bin). Homebrew · npm으로 깐 것은 그 관리자가 올린다 */
export function nativeClaude(home: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const bin = path.join(home, '.local', 'bin', platform === 'win32' ? 'claude.exe' : 'claude')
  try { fs.accessSync(bin, fs.constants.X_OK); return fs.statSync(bin).isFile() ? bin : undefined } catch { return undefined }
}

type Run = (bin: string, args: string[], env: NodeJS.ProcessEnv) => Promise<void>
const runUpdate: Run = (bin, args, env) => new Promise((ok, no) => {
  execFile(bin, args, { env, timeout: TIMEOUT_MS, windowsHide: true }, (e, _out, err) => {
    if (e) no(new Error(err.trim().split('\n').at(-1) || e.message)); else ok()
  })
})

interface UpdateOptions { home?: string; env?: NodeJS.ProcessEnv; run?: Run; /** 사용자가 「새 모델 확인」을 눌렀다: 저절로 업데이트를 꺼 두었어도 돌린다 */ asked?: boolean }

/** `claude update`를 한 번 돌린다. 돌렸으면 true, 돌릴 것이 없으면(없음 · 껐음 · 실행 파일을 정해 둠) false */
export async function updateClaudeCode(o: UpdateOptions = {}): Promise<boolean> {
  const home = o.home ?? os.homedir()
  // 앱이 고른 계정 폴더는 빼고: 업데이트 설정은 이 컴퓨터의 기본 폴더 것을 따른다
  const { CLAUDE_CONFIG_DIR: _account, ...env } = o.env ?? claudeEnv()
  if (env.RW_CLAUDE_BIN || (!o.asked && claudeUpdatesOff(home, env))) return false
  const bin = nativeClaude(home)
  if (!bin) return false
  await once(() => (o.run ?? runUpdate)(bin, ['update'], env))
  forgetClaudeVersion()
  return true
}

/** 저절로 도는 것과 누른 것이 겹치면 하나만 돌리고 함께 기다린다 */
let running: Promise<void> | undefined
function once(f: () => Promise<void>): Promise<void> {
  running ??= f().finally(() => { running = undefined })
  return running
}

/** 누른 것의 답을 기다리는 시간. 서버로 넘긴 요청은 60초에 끊기므로(routes/chatPlace.ts) 그보다 짧게 */
export const ASKED_WAIT_MS = 45_000

/** 모델 메뉴의 「새 모델 확인」: 업데이트를 돌리고, 대화가 쓰는 Claude Code의 전후 버전을 알린다 */
export async function checkNewModels(o: Omit<UpdateOptions, 'asked'> & { wait?: number; version?: () => string | undefined } = {}): Promise<ClaudeUpdated> {
  const version = o.version ?? claudeInUse, before = version()
  const work = updateClaudeCode({ ...o, asked: true }).then((ran) => (ran ? 'done' as const : 'app' as const))
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<'running'>((r) => { timer = setTimeout(() => r('running'), o.wait ?? ASKED_WAIT_MS) })
  try {
    const state = await Promise.race([work, late])
    // 늦게 난 실패는 들을 곳이 없다: 다시 누르면 다시 돌아 까닭이 보인다
    if (state === 'running') work.catch(() => undefined)
    const now = version()
    return { state, ...(now && { version: now }), changed: now !== before }
  } finally { clearTimeout(timer) }
}
