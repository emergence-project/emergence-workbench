// 피드백 파일로 주고받기 (11/8 "친구의 피드백도 관리자인 나는 볼 수 있게"): GitHub 계정이 없는 사용자의 피드백을 관리자에게 옮긴다.
// 보내는 쪽: 피드백 폴더의 날짜 파일과 그 그림을 JSON 한 파일로 묶어 내려받기 폴더에 두고 탐색기 · Finder에서 보여 준다(카카오톡 · 메일로 보낸다).
// 받는 쪽: 그 파일을 피드백 화면에서 가져오면 feedback/from/<보낸 사람>/날짜.md 와 pictures/from-<해시>-<이름>에 둔다.
// 묶음은 늘 그 사람의 피드백 전부라 같은 사람의 새 묶음을 가져오면 날짜 파일을 통째로 바꾼다(여러 번 가져와도 겹치지 않는다).
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { shareableDays } from './feedbackHeld.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export const BUNDLE_FORMAT = 'emergence-workbench-feedback'
/** 다른 사람에게서 가져온 피드백의 하위 폴더 */
export const FROM_DIR = 'from'

export interface FeedbackBundle {
  format: typeof BUNDLE_FORMAT
  version: 1
  from: string
  /** 보낸 앱의 번호 (feedback-sender.json): 이름이 같은 두 사람을 가른다 */
  id?: string
  exportedAt: string
  /** 날짜(YYYY-MM-DD) → 날짜 파일 글 */
  days: Record<string, string>
  /** 그림 파일 이름 → base64 */
  pictures: Record<string, string>
}

const senderFile = (configDir: string) => path.join(configDir, 'feedback-sender.json')

/** 이 앱의 번호: 처음 피드백 파일을 만들 때 정하고 계속 쓴다 (이름이 같은 사람을 가른다) */
export function senderId(configDir: string): string {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(senderFile(configDir), 'utf8'))
    if (v && typeof v === 'object' && 'id' in v && typeof v.id === 'string' && /^[a-z0-9]{6,32}$/.test(v.id)) return v.id
  } catch { /* 처음 */ }
  const id = crypto.randomBytes(6).toString('hex')
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(senderFile(configDir), JSON.stringify({ id }) + '\n')
  return id
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** 그림 파일 이름: 글자(한글 포함) · 숫자 · _ . - 만. 처리 전후 그림은 「…-전.png」처럼 한글 이름이 많다(11/13) */
export const PICTURE_NAME = String.raw`[\p{L}\p{N}_.-]+\.(?:png|jpe?g)`
const PICTURE = new RegExp(`^${PICTURE_NAME}$`, 'u')
const PICTURE_LINE = new RegExp(String.raw`^- 그림: pictures\/(${PICTURE_NAME})\s*$`, 'gmu')
const MAX_PICTURE_BYTES = 5 * 1024 * 1024

/** 피드백 폴더의 날짜 파일과 그 안에 적힌 그림을 묶는다. 중앙 대화가 남긴 글은 사용자가 진행으로 확인한 것만 담는다 (feedbackHeld.ts) */
export function bundleFeedback(dir: string, from: string, now = new Date(), id?: string): FeedbackBundle {
  const days = shareableDays(dir)
  const pictures: Record<string, string> = {}
  for (const text of Object.values(days)) {
    for (const m of text.matchAll(PICTURE_LINE)) {
      const name = m[1]!
      const file = path.join(dir, 'pictures', name)
      if (!pictures[name] && fs.existsSync(file)) pictures[name] = fs.readFileSync(file).toString('base64')
    }
  }
  return { format: BUNDLE_FORMAT, version: 1, from, ...(id && { id }), exportedAt: now.toISOString(), days, pictures }
}

/** 파일 이름 · 폴더 이름에 쓸 수 있게 (한글은 그대로, 경로 기호는 뺀다) */
export function senderFolder(from: string): string {
  const s = from.normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
  return s || t('보낸 사람', 'sender')
}

/** 받는 쪽 폴더 이름: 보낸 사람 이름, 앱 번호가 있으면 뒤에 앞 여섯 자 (예전 중계 서버가 보낸 폴더도 같은 규칙, 12/12에 중계를 지움) */
export const folderFor = (from: string, id?: string) => `${senderFolder(from)}${id && /^[a-z0-9]{6,32}$/.test(id) ? `-${id.slice(0, 6)}` : ''}`
/** 그림 이름 앞에 붙이는 말: 여러 사람의 같은 그림 이름이 부딪히지 않게 */
export const picturePrefix = (folder: string) => `from-${crypto.createHash('sha1').update(folder).digest('hex').slice(0, 8)}-`

/** 내려받기 폴더(없으면 집 폴더)에 묶음을 쓰고 그 경로를 돌려준다 */
export function exportFeedback(dir: string, from: string, home = os.homedir(), now = new Date(), id?: string): { file: string; count: number } {
  const bundle = bundleFeedback(dir, from, now, id)
  const count = Object.values(bundle.days).reduce((n, text) => n + (text.match(/^## /gm)?.length ?? 0), 0)
  if (!count) throw new WorkbenchError(400, t('보낼 피드백이 없습니다. 피드백 모드로 먼저 남겨 주세요', 'There is no feedback to send. Leave some in feedback mode first'))
  const downloads = path.join(home, 'Downloads')
  const folder = fs.existsSync(downloads) ? downloads : home
  const file = path.join(folder, `${t('피드백', 'feedback')}-${senderFolder(from)}-${now.toISOString().slice(0, 10)}.json`)
  writeAtomic(file, JSON.stringify(bundle))
  return { file, count }
}

function readBundle(raw: unknown): FeedbackBundle {
  const bad = () => new WorkbenchError(400, t('Emergence Workbench 피드백 파일이 아닙니다', 'Not an Emergence Workbench feedback file'))
  if (!raw || typeof raw !== 'object' || !('format' in raw) || raw.format !== BUNDLE_FORMAT) throw bad()
  const from = 'from' in raw && typeof raw.from === 'string' ? raw.from : ''
  const id = 'id' in raw && typeof raw.id === 'string' ? raw.id : undefined
  const days = 'days' in raw && raw.days && typeof raw.days === 'object' ? raw.days : null
  const pictures = 'pictures' in raw && raw.pictures && typeof raw.pictures === 'object' ? raw.pictures : {}
  if (!days) throw bad()
  const clean = <T>(o: object, ok: (k: string, v: unknown) => v is T) => Object.fromEntries(Object.entries(o).filter(([k, v]) => ok(k, v)))
  return {
    format: BUNDLE_FORMAT, version: 1, from, ...(id && { id }), exportedAt: 'exportedAt' in raw && typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    days: clean(days, (k, v): v is string => DAY.test(k) && typeof v === 'string'),
    pictures: clean(pictures, (k, v): v is string => PICTURE.test(k) && typeof v === 'string'),
  }
}

/** 날짜 파일의 그림 줄을 받는 쪽 이름으로 */
export const rewritePictures = (text: string, prefix: string) => text.replace(PICTURE_LINE, (_, name: string) => `- 그림: pictures/${prefix}${name}`)

/** 받은 묶음을 feedback/from/<보낸 사람>/에 둔다. 같은 사람의 날짜 파일은 새 묶음으로 바꾼다 */
export function importFeedback(dir: string, raw: unknown): { from: string; count: number; days: number; pictures: number } {
  const b = readBundle(raw)
  const folder = folderFor(b.from, b.id)
  const prefix = picturePrefix(folder)
  const target = path.join(dir, FROM_DIR, folder)
  fs.mkdirSync(target, { recursive: true })
  let count = 0
  for (const [day, text] of Object.entries(b.days)) {
    count += text.match(/^## /gm)?.length ?? 0
    writeAtomic(path.join(target, `${day}.md`), rewritePictures(text, prefix))
  }
  let pictures = 0
  for (const [name, data] of Object.entries(b.pictures)) {
    const buf = Buffer.from(data, 'base64')
    if (!buf.length || buf.length > MAX_PICTURE_BYTES) continue
    fs.mkdirSync(path.join(dir, 'pictures'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'pictures', prefix + name), buf)
    pictures++
  }
  return { from: folder, count, days: Object.keys(b.days).length, pictures }
}

/**
 * 보이는 이름 (11/9 20:44 · 시안 8절 "이름은 보낸 사람이 정하게"): 폴더는 <이름>-<앱 번호 여섯 자>라서 보낸 사람이 이름을 바꾸면 새 폴더가 생기고
 * 옛 날짜는 옛 이름 폴더에 남는다. 같은 앱 번호의 폴더 가운데 가장 최근 날짜를 가진 폴더의 이름을 그 번호의 모든 피드백에 보인다.
 * 폴더 이름(source)은 처리 기록의 열쇠라 그대로 둔다.
 */
export function senderNames(folders: { name: string; latest: string }[]): Map<string, string> {
  const split = (name: string) => { const m = /^(.*)-([a-z0-9]{6})$/.exec(name); return m ? { base: m[1]!, id: m[2]! } : { base: name, id: '' } }
  const newest = new Map<string, { latest: string; base: string }>()
  for (const f of folders) {
    const { base, id } = split(f.name)
    if (!id) continue
    const cur = newest.get(id)
    if (!cur || f.latest > cur.latest) newest.set(id, { latest: f.latest, base })
  }
  return new Map(folders.map((f) => { const { base, id } = split(f.name); return [f.name, id ? newest.get(id)!.base : base] }))
}

/** 가져온 사람들의 날짜 파일: 피드백 목록이 함께 읽는다 (source = 보낸 사람 폴더, sender = 보이는 이름) */
export function importedDayFiles(dir: string): { file: string; date: string; source: string; sender: string }[] {
  const root = path.join(dir, FROM_DIR)
  if (!fs.existsSync(root)) return []
  const folders = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
    const days = fs.readdirSync(path.join(root, d.name)).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort()
    return { name: d.name, days, latest: days.at(-1)?.slice(0, 10) ?? '' }
  })
  const names = senderNames(folders)
  return folders.flatMap((d) => d.days.map((f) => ({ file: path.join(root, d.name, f), date: f.slice(0, 10), source: d.name, sender: names.get(d.name) ?? d.name })))
}
