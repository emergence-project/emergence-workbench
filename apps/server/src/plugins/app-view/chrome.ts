/**
 * 보이지 않는 크롬 하나 (확장 app-view). 앱 서버가 띄우고, 에이전트는 닿지 못한다.
 * - 조종은 파이프(fd 3 · 4)로만 한다. 포트를 열면 격리 안의 명령이 그 포트로 크롬을 부릴 수 있다.
 * - 프로필은 그때 만든 빈 임시 폴더다. 사용자의 크롬 기록 · 로그인 · 쿠키를 쓰지 않는다.
 * - 어느 주소를 열든 연결은 모두 보기 전용 입구의 포트로 간다. 인터넷에도, 이 컴퓨터의 다른 포트에도 닿지 못한다.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable, Writable } from 'node:stream'
import { ownChild, stopChildSurely } from '../../childStop.js'

const MAC = ['Google Chrome.app/Contents/MacOS/Google Chrome', 'Chromium.app/Contents/MacOS/Chromium', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
const LINUX = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge']
const WINDOWS = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe']

/** 이 컴퓨터에 깔린 크롬 계열. 앱이 받아 오지는 않는다 */
export function findChrome(platform = process.platform, env = process.env, exists = fs.existsSync): string | undefined {
  const places = platform === 'darwin' ? ['/Applications', path.join(os.homedir(), 'Applications')].flatMap((d) => MAC.map((x) => `${d}/${x}`))
    : platform === 'win32' ? [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].flatMap((d) => (d ? WINDOWS.map((x) => `${d}\\${x}`) : []))
    : LINUX
  return places.find((p) => exists(p))
}

const ARGS = [
  '--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking',
  '--disable-component-update', '--mute-audio', '--hide-scrollbars', '--no-proxy-server',
  // 앱이 불러오는 라이브러리 하나가 켜질 때 WebGL을 찾고, 없으면 앱이 빈 화면으로 멈춘다 (2027-01-01에 봄)
  '--enable-unsafe-swiftshader',
  // 맥: 크롬이 키체인을 열겠다고 사용자에게 묻지 않게
  '--use-mock-keychain', '--password-store=basic', '--deny-permission-prompts',
]

interface Reply { id?: number; result?: Record<string, unknown>; error?: { message: string }; method?: string; params?: Record<string, unknown>; sessionId?: string }
export type CdpEvent = { method: string; params: Record<string, unknown> }

export class Chrome {
  private next = 1
  private readonly waiting = new Map<number, { method: string; ok:(v: Record<string, unknown>) => void; no: (e: Error) => void }>()
  private readonly listeners = new Map<string, (e: CdpEvent) => void>()
  private rest = ''
  /** 꺼진 까닭 (종료 코드 · 신호 · 띄우지 못한 오류) */
  private closed = 'Chrome closed'
  alive = true

  private constructor(private readonly proc: ReturnType<typeof spawn>, private readonly input: Writable, output: Readable, private readonly profile: string) {
    proc.once('exit', (code, signal) => this.ended(signal ?? `exit ${code}`))
    proc.once('error', (e) => this.ended(e.message))
    // 크롬이 꺼지면 파이프 오류가 종료 알림보다 먼저 올 수 있다: 종료 코드를 남기도록 잠깐 기다린다
    input.on('error', (e) => setTimeout(() => this.ended(e.message), 500))
    output.setEncoding('utf8')
    output.on('data', (s: string) => this.read(s))
  }

  /** port: 보기 전용 입구의 포트. 크롬의 모든 연결이 여기로 온다 */
  static start(file: string, port: number, more: readonly string[] = []): Chrome {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-app-view-'))
    try { return Chrome.open(file, [`--host-resolver-rules=MAP * 127.0.0.1:${port}`, ...more], profile) } catch (e) { fs.rmSync(profile, { recursive: true, force: true }); throw e }
  }

  private static open(file: string, more: readonly string[], profile: string): Chrome {
    const proc = ownChild(spawn(file, [...ARGS, `--user-data-dir=${profile}`, ...more, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, LANG: process.env.LANG } }))
    const input = proc.stdio[3], output = proc.stdio[4]
    if (!(input instanceof Writable) || !(output instanceof Readable)) { proc.kill(); throw new Error('no pipe to Chrome') }
    return new Chrome(proc, input, output, profile)
  }

  private read(s: string): void {
    const parts = (this.rest + s).split('\0')
    this.rest = parts.pop() ?? ''
    for (const p of parts) {
      const m: Reply = JSON.parse(p)
      if (m.id !== undefined) {
        const w = this.waiting.get(m.id)
        this.waiting.delete(m.id)
        if (m.error) w?.no(new Error(m.error.message)); else w?.ok(m.result ?? {})
      } else if (m.method && m.sessionId) this.listeners.get(m.sessionId)?.({ method: m.method, params: m.params ?? {} })
    }
  }

  /** 크롬이 아직 답하지 않은 명령의 이름 */
  get pending(): string[] { return [...this.waiting.values()].map((w) => w.method) }

  private ended(why: string): void {
    if (!this.alive) return
    this.alive = false
    this.closed = `Chrome closed (${why})`
    for (const w of this.waiting.values()) w.no(new Error(`${this.closed} during ${w.method}`))
    this.waiting.clear()
    // 방금 만든 빈 프로필만 지운다
    setTimeout(() => fs.rm(this.profile, { recursive: true, force: true, maxRetries: 3 }, () => {}), 200).unref()
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown>> {
    if (!this.alive) return Promise.reject(new Error(`${this.closed} before ${method}`))
    const id = this.next++
    return new Promise((ok, no) => {
      this.waiting.set(id, { method, ok, no })
      this.input.write(`${JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) })}\0`)
    })
  }

  /** 새 탭 하나. 쓰고 나면 close를 부른다 */
  async tab(on: (e: CdpEvent) => void): Promise<{ send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>; close: () => Promise<void> }> {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true })
    const at = String(sessionId)
    this.listeners.set(at, on)
    return {
      send: (method, params) => this.send(method, params, at),
      close: async () => { this.listeners.delete(at); await this.send('Target.closeTarget', { targetId }).catch(() => { /* 이미 닫혔다 */ }) },
    }
  }

  stop(): void { stopChildSurely(this.proc, 2000) }
}
