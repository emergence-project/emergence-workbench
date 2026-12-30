/**
 * 이 컴퓨터에 연결된 클라우드 (명세 172): 논문 PDF 저장 위치의 목록을 고정하지 않고, 클라우드 앱이 만든 폴더를 읽어 만든다.
 * - 맥: ~/Library/CloudStorage의 폴더 하나가 클라우드 계정 하나다(Google Drive · Dropbox · OneDrive · Box …, 이름은 `<서비스>-<계정>`). iCloud Drive는 ~/Library/Mobile Documents에 있다.
 * - 윈도우 · 리눅스와 옛 맥 앱: 홈 바로 아래의 폴더.
 * 처음 보는 서비스도 폴더 이름 그대로 보인다. 클라우드에 로그인하거나 파일을 받지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CloudPlace } from '@rw/core/contract/library'
import { cloudOf } from './papers.js'

const ICLOUD = 'Library/Mobile Documents/com~apple~CloudDocs', STORAGE = 'Library/CloudStorage'
/** 폴더 이름의 앞말 → 화면의 이름 */
const NAMES: Record<string, string> = { GoogleDrive: 'Google Drive', OneDrive: 'OneDrive', Dropbox: 'Dropbox', Box: 'Box', ProtonDrive: 'Proton Drive' }
/** 홈 바로 아래에 폴더를 두는 클라우드. 이름 뒤에 계정이 붙기도 한다 (OneDrive - 회사, Dropbox (회사)) */
const AT_HOME = /^(iCloudDrive|Google Drive|OneDrive|Dropbox)(?: - (.+)| \((.+)\))?$/
/** Google Drive 폴더의 맨 위에서 내 파일이 아닌 것 */
const NOT_MINE = ['shared drives', '공유 드라이브', 'other computers', 'computers', '다른 컴퓨터', '컴퓨터']
const MY_DRIVE = ['my drive', '내 드라이브']
/** 앱이 고른 클라우드 안에 만드는 폴더 */
export const PAPERS_IN_CLOUD = ['Emergence Workbench', 'papers'] as const
/** 클라우드 폴더를 읽는 데 기다리는 시간: 연결이 끊긴 클라우드 하나 때문에 설정이 멈추지 않게 */
const WAIT_MS = 3000

const real = (p: string): string => { try { return fs.realpathSync.native(p) } catch { return p } }
/** NFD로 적힌 한글 폴더 이름도 같게 본다 (맥) */
const plain = (s: string): string => s.normalize('NFC').toLowerCase()

/** 실패하거나 ms 안에 끝나지 않으면 other. 클라우드가 답하지 않거나 macOS가 허락을 묻는 동안 앱 전체가 멈추지 않게, 클라우드의 파일은 늘 이것으로 본다 */
function within<T>(work: Promise<T>, ms: number, other: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(other), ms) })
  return Promise.race([work.catch(() => other), late]).finally(() => clearTimeout(timer))
}
const isDir = (p: string): Promise<boolean> => within(fs.promises.stat(p).then((s) => s.isDirectory()), WAIT_MS, false)
const list = (dir: string): Promise<string[]> => within(fs.promises.readdir(dir), WAIT_MS, []).then((names) => names.filter((n) => !n.startsWith('.')).sort())
const isDenied = (e: unknown): boolean => e instanceof Error && 'code' in e && (e.code === 'EPERM' || e.code === 'EACCES')
/** 읽어 보면 오류로 답하는 클라우드는 연결이 끊긴 것이다(MYBOX의 남은 폴더가 ETIMEDOUT을 냄, 12/30 맥북). 허락이 없거나 늦는 것은 연결된 것으로 본다 */
const answers = (dir: string): Promise<boolean> => within(fs.promises.readdir(dir).then(() => true, isDenied), WAIT_MS, true)
/** 클라우드 안에 폴더를 만든다. 사용자가 macOS의 허락 창에 답할 시간을 준다. denied = macOS가 막음, silent = 클라우드가 답하지 않음 */
export const makeFolder = (dir: string, ms = 30_000): Promise<'ok' | 'denied' | 'silent'> =>
  within(fs.promises.mkdir(dir, { recursive: true }).then(() => 'ok' as const, (e: unknown) => isDenied(e) ? 'denied' as const : 'silent' as const), ms, 'silent')
/** 다시 연결할 때 맥이 옛 폴더에 붙이는 때: 「Dropbox (2026. 11. 26. 오후 7:02)」. 날짜가 없는 폴더가 함께 있으면 옛것이라 목록에서 뺀다 */
const OLD = / \([^()]*\d{1,2}[:.]\d{2}[^()]*\)$/

/** CloudStorage의 폴더 이름 → 서비스와 계정. 모르는 서비스는 이름 그대로 */
export function placeName(folder: string): { name: string; account?: string } {
  const at = folder.indexOf('-'), head = at < 0 ? folder : folder.slice(0, at), tail = at < 0 ? '' : folder.slice(at + 1).trim(), name = NAMES[head]
  if (!name) return { name: folder }
  return { name, ...(tail && tail !== head && { account: tail }) }
}

/** 이 컴퓨터에 연결된 클라우드. id는 그 클라우드 폴더의 경로다 */
export async function findClouds(home: string): Promise<CloudPlace[]> {
  const out: CloudPlace[] = [], seen = new Set<string>()
  const add = async (dir: string, v: { name: string; account?: string }) => {
    const id = real(dir)
    if (seen.has(id) || !await isDir(id)) return
    seen.add(id); out.push({ id, ...v })
  }
  await add(path.join(home, ICLOUD), { name: 'iCloud Drive' })
  const hasICloud = out.length > 0
  const names = await list(path.join(home, STORAGE)), old = (n: string) => OLD.test(n) && names.includes(n.replace(OLD, ''))
  for (const n of names) if (!(hasICloud && n.startsWith('iCloud')) && !old(n) && await answers(path.join(home, STORAGE, n))) await add(path.join(home, STORAGE, n), placeName(n))
  for (const n of await list(home)) {
    const m = AT_HOME.exec(n)
    if (m) await add(path.join(home, n), { name: m[1] === 'iCloudDrive' ? 'iCloud Drive' : m[1]!, ...((m[2] ?? m[3]) && { account: m[2] ?? m[3] }) })
  }
  return out
}

/** 클라우드 안에서 파일을 쓸 수 있는 맨 위. Google Drive는 계정 폴더 아래의 「내 드라이브」다. 읽지 못하면 undefined */
export async function writableRoot(place: CloudPlace): Promise<string | undefined> {
  if (place.name !== 'Google Drive') return place.id
  const names = await list(place.id), mine = names.find((n) => MY_DRIVE.includes(plain(n)))
  if (mine) return path.join(place.id, mine)
  // 다른 언어의 「내 드라이브」: 공유 드라이브 등을 뺀 폴더가 하나뿐일 때만. 계정 폴더 바로 아래에는 쓸 수 없다
  const rest: string[] = []
  for (const n of names) if (!NOT_MINE.includes(plain(n)) && await isDir(path.join(place.id, n))) rest.push(n)
  return rest.length === 1 ? path.join(place.id, rest[0]!) : undefined
}

/** 맥이 클라우드를 두는 폴더 안인가 */
export const inStorage = (dir: string, home: string): boolean => isIn(dir, path.join(home, STORAGE))
export const isIn = (dir: string, parent: string): boolean => { const r = path.relative(real(parent), real(dir)); return !path.isAbsolute(r) && r !== '..' && !r.startsWith(`..${path.sep}`) }

/**
 * 클라우드가 맞추는 폴더인가. 폴더가 지금 없어도(연결이 끊김) 경로로 안다.
 * 계정 동기화가 이 안에 git 저장소를 만들거나 GitHub에 올리지 않게 본다 (accountSync.ts)
 */
export function inCloud(dir: string, home: string): boolean {
  return [dir, real(dir)].some((d) => {
    if (cloudOf(d) !== 'local') return true
    const parts = path.relative([home, real(home)].find((h) => isIn(d, h)) ?? home, d).split(path.sep)
    return parts.slice(0, 2).join('/') === STORAGE || AT_HOME.test(parts[0] ?? '')
  })
}
