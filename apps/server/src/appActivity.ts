/**
 * 앱 이력의 활동 (12/27 사용자 결정): 설정이 바뀐 것과 앱이 스스로 한 일을 설정 폴더 history/activity.jsonl에 한 줄씩 적는다. 컴퓨터마다 따로이고 저장소에 올리지 않는다.
 * - 일이 생겼을 때만 쓴다. 쓰지 못해도 원래 일을 막지 않는다.
 * - PR과 대화는 적지 않는다: 읽을 때 git 기록과 대화 목록에서 가져온다 (appActivityRead.ts).
 * - 90일이 지난 줄은 앱을 켠 뒤 처음 쓸 때 뺀다. 2MB를 넘으면 오래된 절반을 뺀다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { HISTORY_DIR } from './appHistory.js'
import { writeAtomic } from './fsutil.js'
import { settingChanges, type SettingChange } from './settingsDiff.js'

export const ACTIVITY_DAYS = 90
const MAX_BYTES = 2 * 1024 * 1024
/** 값을 남기지 않는 같은 칸(위젯 배치 등)을 잇달아 고치면 이 동안은 한 줄만 */
const QUIET_MS = 10 * 60_000

/** start = 앱을 켬(app = 버전, fresh = 앞과 다른 버전), tidy = 끝난 작업 폴더 n개를 치움 */
export type AppAct = { what: 'start'; app?: string; fresh?: true } | { what: 'tidy'; n: number }
export type Act = { at: string } & (({ kind: 'setting' } & SettingChange) | ({ kind: 'app' } & AppAct))

export class AppActivity {
  readonly file: string
  private size: number | null = null
  private readonly quiet = new Map<string, number>()

  constructor(configDir: string, private readonly app?: string, private readonly now: () => Date = () => new Date()) {
    this.file = path.join(configDir, HISTORY_DIR, 'activity.jsonl')
  }

  /** 90일 안의 것, 오래된 것부터 */
  acts(): Act[] {
    let raw: string
    try { raw = fs.readFileSync(this.file, 'utf8') } catch { return [] }
    const from = new Date(this.now().getTime() - ACTIVITY_DAYS * 86_400_000).toISOString(), out: Act[] = []
    for (const l of raw.split('\n')) {
      // 쓰다 끊긴 줄은 그 줄만 버린다
      try { const v = l && JSON.parse(l) as Act; if (v && typeof v.at === 'string' && v.at >= from) out.push(v) } catch { /* 다음 줄 */ }
    }
    return out
  }

  private keep(acts: Act[]): void {
    const text = acts.map((a) => `${JSON.stringify(a)}\n`).join('')
    writeAtomic(this.file, text, { mode: 0o600 })
    this.size = Buffer.byteLength(text)
  }

  private add(a: Act): void {
    if (this.size === null) {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      if (fs.existsSync(this.file)) this.keep(this.acts())
      else this.size = 0
    }
    const s = `${JSON.stringify(a)}\n`
    fs.appendFileSync(this.file, s, { mode: 0o600 })
    this.size = (this.size ?? 0) + Buffer.byteLength(s)
    if (this.size > MAX_BYTES) { const all = this.acts(); this.keep(all.slice(Math.floor(all.length / 2))) }
  }

  setting(c: SettingChange): void {
    try {
      const at = this.now()
      if (c.from === undefined) {
        const last = this.quiet.get(c.key)
        if (last !== undefined && at.getTime() - last < QUIET_MS) return
        this.quiet.set(c.key, at.getTime())
      }
      this.add({ at: at.toISOString(), kind: 'setting', ...c })
    } catch { /* 적지 못해도 설정은 저장되었다 */ }
  }

  did(a: AppAct): void {
    try { this.add({ at: this.now().toISOString(), kind: 'app', ...a }) } catch { /* 적지 못해도 한 일은 그대로다 */ }
  }

  /** 앱을 켰다. 앞에 켠 버전과 다르면 새 버전이다 */
  started(): void {
    const last = this.acts().reverse().find((a) => a.kind === 'app' && a.what === 'start')
    const old = last?.kind === 'app' && last.what === 'start' ? last.app : undefined
    this.did({ what: 'start', ...(this.app && { app: this.app }), ...(old && this.app && old !== this.app && { fresh: true as const }) })
  }
}

/** 이 프로세스의 활동 (app.ts가 정한다). 정하기 전에는 아무것도 적지 않는다 */
let here: AppActivity | undefined
export function setAppActivity(a: AppActivity): void { here = a }
export const appActivity = (): AppActivity | undefined => here

/** 설정 파일을 저장한 뒤 (registrySettings.ts): 바뀐 칸마다 한 줄 */
export function noteSettings(before: unknown, after: unknown): void {
  if (!here) return
  try { for (const c of settingChanges(before, after)) here.setting(c) } catch { /* 견주지 못해도 설정은 저장되었다 */ }
}
