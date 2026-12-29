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
const isDir = (p: string): boolean => { try { return fs.statSync(p).isDirectory() } catch { return false } }
/** NFD로 적힌 한글 폴더 이름도 같게 본다 (맥) */
const plain = (s: string): string => s.normalize('NFC').toLowerCase()

function list(dir: string): Promise<string[]> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<string[]>((resolve) => { timer = setTimeout(() => resolve([]), WAIT_MS) })
  return Promise.race([fs.promises.readdir(dir).catch(() => []), late]).then((names) => names.filter((n) => !n.startsWith('.')).sort()).finally(() => clearTimeout(timer))
}

/** CloudStorage의 폴더 이름 → 서비스와 계정. 모르는 서비스는 이름 그대로 */
export function placeName(folder: string): { name: string; account?: string } {
  const at = folder.indexOf('-'), head = at < 0 ? folder : folder.slice(0, at), tail = at < 0 ? '' : folder.slice(at + 1).trim(), name = NAMES[head]
  if (!name) return { name: folder }
  return { name, ...(tail && tail !== head && { account: tail }) }
}

/** 이 컴퓨터에 연결된 클라우드. id는 그 클라우드 폴더의 경로다 */
export async function findClouds(home: string): Promise<CloudPlace[]> {
  const out: CloudPlace[] = [], seen = new Set<string>()
  const add = (dir: string, v: { name: string; account?: string }) => {
    const id = real(dir)
    if (seen.has(id) || !isDir(id)) return
    seen.add(id); out.push({ id, ...v })
  }
  add(path.join(home, ICLOUD), { name: 'iCloud Drive' })
  const hasICloud = out.length > 0
  for (const n of await list(path.join(home, STORAGE))) if (!(hasICloud && n.startsWith('iCloud'))) add(path.join(home, STORAGE, n), placeName(n))
  for (const n of await list(home)) {
    const m = AT_HOME.exec(n)
    if (m) add(path.join(home, n), { name: m[1] === 'iCloudDrive' ? 'iCloud Drive' : m[1]!, ...((m[2] ?? m[3]) && { account: m[2] ?? m[3] }) })
  }
  return out
}

/** 클라우드 안에서 파일을 쓸 수 있는 맨 위. Google Drive는 계정 폴더 아래의 「내 드라이브」다. 읽지 못하면 undefined */
export async function writableRoot(place: CloudPlace): Promise<string | undefined> {
  if (place.name !== 'Google Drive') return place.id
  const names = await list(place.id), mine = names.find((n) => MY_DRIVE.includes(plain(n)))
  if (mine) return path.join(place.id, mine)
  // 다른 언어의 「내 드라이브」: 공유 드라이브 등을 뺀 폴더가 하나뿐일 때만. 계정 폴더 바로 아래에는 쓸 수 없다
  const rest = names.filter((n) => !NOT_MINE.includes(plain(n)) && isDir(path.join(place.id, n)))
  return rest.length === 1 ? path.join(place.id, rest[0]!) : undefined
}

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
