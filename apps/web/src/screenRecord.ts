import type { ImageIn } from '@rw/core/contract/agentChats'
import { flash } from './flash'
import { t } from './i18n'
import { phoneNow } from './phoneLayout'
import { WEBKIT } from './screenCapture'

/**
 * 화면 녹화 (2027-01-01 시안 app-record): 사용자가 ＋ 메뉴에서 누를 때만 많아야 10초를 찍는다.
 * Claude와 Codex는 동영상을 받지 않는다. 그래서 0.1초마다 화면을 보고, 바뀐 때의 장면만 골라 몇 초인지 적은 그림으로 만든다.
 * 영상 파일은 만들지 않고 서버로도 보내지 않는다. 그림은 입력란에 붙고, 사용자가 보내야 나간다.
 * 에이전트가 보는 앱 화면(app_look)에서는 화면 찍기가 막혀 있다 (plugins/app-view/press.ts)
 */
export const RECORD_MS = 10_000
const EVERY_MS = 100
export const MAX_SCENES = 12
const PER_SHEET = 6
/** 한 번의 녹화가 만드는 그림 수의 한도 */
export const MAX_SHEETS = Math.ceil(MAX_SCENES / PER_SHEET)

/** 견주는 그림의 크기. 한 칸이 화면의 9px 남짓이라 깜빡이는 커서와 막대의 초 숫자는 바뀐 것으로 치지 않는다 */
const GRID_W = 160, GRID_H = 100
/** 이만큼 밝기가 달라진 칸이 이만큼 있으면 바뀐 것 */
const CELL_DIFF = 12, MIN_CELLS = 6

export function changedCells(a: Uint8Array, b: Uint8Array): number {
  let n = 0
  for (let i = 0; i < a.length; i++) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > CELL_DIFF) n++
  return n
}

export interface Scene<T> { ms: number; grid: Uint8Array; /** 앞 장면과 다른 칸 수 */ cells: number; pic: T }

/** 바뀐 장면만 모은다. 한도를 넘으면 앞 장면과 가장 덜 다른 것을 버린다. 첫 장면과 마지막 장면은 남긴다 */
export class ScenePicker<T> {
  readonly scenes: Scene<T>[] = []
  /** pic은 남길 장면일 때만 부른다 */
  add(ms: number, grid: Uint8Array, pic: () => T): void {
    const last = this.scenes.at(-1), cells = last ? changedCells(last.grid, grid) : Infinity
    if (cells < MIN_CELLS) return
    this.scenes.push({ ms, grid, cells, pic: pic() })
    if (this.scenes.length <= MAX_SCENES) return
    const inner = this.scenes.slice(1, -1)
    const at = 1 + inner.reduce((low, s, i) => (s.cells < (inner[low]?.cells ?? Infinity) ? i : low), 0)
    this.scenes.splice(at, 1)
    const before = this.scenes[at - 1], after = this.scenes[at]
    if (before && after) after.cells = changedCells(before.grid, after.grid)
  }
}

/** 장면 하나의 크기. 그림 한 장의 긴 쪽이 1,560px 남짓이라 에이전트가 받을 때 더 줄지 않는다 */
const CELL_W = 770, CELL_H = 482
export function cellSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, CELL_W / w, CELL_H / h)
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const seconds = (ms: number) => (ms / 1000).toFixed(1)

type Sheet = ImageIn & { name: string }
/** 고른 장면을 여섯씩 한 그림에. 몇 초의 장면인지 그림 안에 적어, 그림만 받는 에이전트도 차례를 안다 */
function sheets(scenes: Scene<HTMLCanvasElement>[], total: number): Sheet[] {
  const out: Sheet[] = [], css = getComputedStyle(document.documentElement), paint = (name: string) => css.getPropertyValue(name).trim()
  for (let from = 0; from < scenes.length; from += PER_SHEET) {
    const part = scenes.slice(from, from + PER_SHEET), cols = part.length > 1 ? 2 : 1, gap = 8, head = 30, foot = 26
    const w = Math.max(...part.map((s) => s.pic.width)), h = Math.max(...part.map((s) => s.pic.height))
    const c = canvas(Math.max(560, cols * (w + gap) + gap), head + Math.ceil(part.length / cols) * (h + foot) + gap), x = c.getContext('2d')
    if (!x) break
    const label = t(`화면 녹화 ${seconds(total)}초 · 장면 ${from + 1}–${from + part.length} (모두 ${scenes.length}) · 화면이 바뀐 때만 골랐습니다`, `Screen recording ${seconds(total)} s · scenes ${from + 1}–${from + part.length} of ${scenes.length} · only moments when the screen changed`)
    x.fillStyle = paint('--bg'); x.fillRect(0, 0, c.width, c.height)
    x.fillStyle = paint('--text'); x.strokeStyle = paint('--line-strong'); x.font = '600 15px system-ui, sans-serif'; x.fillText(label, gap, 21)
    x.font = '15px system-ui, sans-serif'
    part.forEach((s, i) => {
      const left = gap + (i % cols) * (w + gap), top = head + Math.floor(i / cols) * (h + foot)
      x.drawImage(s.pic, left, top)
      x.strokeRect(left + 0.5, top + 0.5, s.pic.width - 1, s.pic.height - 1)
      x.fillText(t(`${from + i + 1} · ${seconds(s.ms)}초`, `${from + i + 1} · ${seconds(s.ms)} s`), left, top + h + 18)
    })
    const data = c.toDataURL('image/jpeg', 0.85).split(',')[1]
    if (data) out.push({ type: 'image/jpeg', data, name: t(`화면 녹화 ${seconds(total)}초 (${out.length + 1})`, `Screen recording ${seconds(total)} s (${out.length + 1})`) })
  }
  return out
}

/** 이 창에서 화면을 찍을 수 있나 (폰의 브라우저에는 없다) */
export const canRecord = (): boolean => !phoneNow() && typeof navigator.mediaDevices?.getDisplayMedia === 'function'

/** 찍는 중이면 그 녹화. 하나뿐이고, 입력란이 아니라 앱이 들고 있어 다른 화면으로 옮겨 가도 이어진다 (RecordBar) */
let now: { stop(): void } | null = null
let asking = false
const watchers = new Set<() => void>()
const set = (v: typeof now) => { now = v; for (const f of watchers) f() }
export const watchRecording = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f) } }
export const recordingNow = () => now

function whyNot(e: unknown): string | null {
  const name = e instanceof Error ? e.name : '', text = e instanceof Error ? e.message : String(e)
  // 크롬: 사용자가 고르는 창을 닫음. macOS가 막은 것은 글에 system이 있다
  if (name === 'NotAllowedError' && !WEBKIT) return /system/i.test(text) ? t('macOS가 화면 기록을 막았습니다. 시스템 설정 › 개인정보 보호 및 보안 › 화면 기록에서 이 브라우저를 켜 주세요', 'macOS blocked screen recording. Turn this browser on in System Settings › Privacy & Security › Screen Recording') : null
  return t('이 창에서는 녹화할 수 없습니다. 크롬에서 앱을 열어 주세요', 'This window cannot record the screen. Open the app in Chrome')
}

/** 찍을 화면을 사용자에게 묻고 찍는다. 끝나면 그림을 done에 준다. 부른 입력란이 사라져도 done은 불린다 */
export async function recordScreen(done: (pics: Sheet[]) => void): Promise<void> {
  if (now || asking) return
  asking = true
  let stream: MediaStream | null = null
  try {
    // 이 탭을 먼저 권한다 (크롬). 모르는 브라우저는 이 칸을 무시한다
    const want: DisplayMediaStreamOptions & { preferCurrentTab?: boolean } = { video: { frameRate: 30 }, audio: false, preferCurrentTab: true }
    stream = await navigator.mediaDevices.getDisplayMedia(want)
    await shoot(stream, done)
  } catch (e) {
    const why = whyNot(e)
    if (why) flash(why, undefined, { error: true })
  } finally {
    asking = false
    for (const track of stream?.getTracks() ?? []) track.stop()
    if (now) set(null)
  }
}

async function shoot(stream: MediaStream, done: (pics: Sheet[]) => void): Promise<void> {
  const video = document.createElement('video')
  video.muted = true; video.playsInline = true; video.srcObject = stream
  await video.play()
  const small = canvas(GRID_W, GRID_H).getContext('2d', { willReadFrequently: true })
  if (!small) throw new Error('canvas')
  small.imageSmoothingQuality = 'high'
  const picker = new ScenePicker<HTMLCanvasElement>(), t0 = performance.now(), at = () => Math.min(RECORD_MS, performance.now() - t0)
  const look = () => {
    if (!video.videoWidth) return
    small.drawImage(video, 0, 0, GRID_W, GRID_H)
    const px = small.getImageData(0, 0, GRID_W, GRID_H).data, grid = new Uint8Array(GRID_W * GRID_H)
    for (let i = 0; i < grid.length; i++) grid[i] = ((px[i * 4] ?? 0) * 3 + (px[i * 4 + 1] ?? 0) * 6 + (px[i * 4 + 2] ?? 0)) / 10
    picker.add(at(), grid, () => {
      const size = cellSize(video.videoWidth, video.videoHeight), c = canvas(size.w, size.h), x = c.getContext('2d')
      if (x) { x.imageSmoothingQuality = 'high'; x.drawImage(video, 0, 0, size.w, size.h) }
      return c
    })
  }
  await new Promise<void>((end) => {
    const stop = () => { clearInterval(timer); clearTimeout(limit); end() }
    const timer = setInterval(look, EVERY_MS), limit = setTimeout(stop, RECORD_MS)
    // 브라우저의 「공유 중지」로 끝낸 것도 같다
    for (const track of stream.getTracks()) track.addEventListener('ended', stop)
    set({ stop })
    look()
  })
  const total = at()
  for (const track of stream.getTracks()) track.stop()
  set(null)
  const pics = sheets(picker.scenes, total)
  if (pics.length) done(pics)
  else flash(t('찍힌 장면이 없습니다. 다시 녹화해 주세요', 'Nothing was recorded. Please record again'), undefined, { error: true })
}
