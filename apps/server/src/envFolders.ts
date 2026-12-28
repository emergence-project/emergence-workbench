/**
 * 환경의 폴더 (명세 138 PR 1): 대화가 열릴 때 환경(core envOf: 중앙 · 프로젝트와 라이브러리 · 앱 개발)이 읽는 폴더와 고치는 폴더를 정하고, 그 하나로 격리와 파일 도구의 벽을 만든다.
 * - 더할 수 없는 폴더(refusal)는 더할 때와 쓸 때 모두 본다: 더한 뒤에 링크로 바뀌었을 수 있다.
 * - 닫을 곳 · 열 곳을 만드는 함수는 wallFor 하나다. 셸은 agentSandbox.ts가, 파일 도구는 agentPolicy.ts와 Claude Code의 읽기 벽(agentRunner.ts)이 같은 값을 쓴다.
 * - 벽은 격리가 실제로 걸리는 맥의 Claude 대화에만 세운다. 다른 대화의 격리 설정과 판정은 전과 같다.
 * 어느 폴더를 열어야 도구가 도는지는 .agents/notes/2026-12-25-spec-138-read-walls.md에서 시험했다.
 */
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CHAT_ENVS, type ChatEnv } from '@rw/core'
import { appFile } from './agentPaths.js'
import { realPlace, within } from './agentPlaces.js'
import { claudeTooOld, WALL_CLAUDE } from './ask.js'
import { sandboxReady } from './agentIsolation.js'
import { realAt, wallRoots, type AddedFolder, type EnvFolders } from './envFolderParts.js'
import type { RunInput } from './agentRun.js'
import { homeDenied, ownGitDirs } from './agentSandbox.js'
import { appBoxOn, boxedClone } from './appBox.js'
import { isClone } from './appClone.js'
import { isInside } from './fsutil.js'
import { git, publicEmailFile } from './git.js'
import { GIT_WRAPPER } from './gitBox.js'
import { t } from './i18n.js'
import { processTexEnv, withTinyTex } from './texTools.js'
import { WorkbenchError } from './workbench.js'
import { inAppCopy, isAppRepo } from './workFolder.js'

/** 대화 하나의 폴더 (작업 폴더는 빼고). files = 파일 도구로만 읽는 곳 (셸은 전처럼 막힌다). more = 읽지만 지침에 경로를 적지 않는 곳 (이 대화와 상관없는 프로젝트 · 앱 코드). lowered = 「읽기와 수정」으로 추가했지만 「읽기」로 낮춘 것과 그 까닭. roots = 다른 대화가 뿌리로 쓰는 폴더 모두 (등록한 프로젝트 · 라이브러리 · 환경마다 추가한 폴더): 이 대화가 읽지 않아도 옮기거나 바꿔 놓지 못하게 한다 */
export interface ChatFolders { read: string[]; write: string[]; files: string[]; more?: string[]; roots?: string[]; lowered?: { path: string; why: string }[]; /** 앱 고치기의 보호 경로 (protectedList.ts): 격리된 Codex는 읽기만 한다. null = 목록을 읽지 못함 */ kept?: readonly string[] | null }


const real = realAt
const isDir = (p: string) => { try { return fs.statSync(p).isDirectory() } catch { return false } }
const isFile = (p: string) => { try { return fs.statSync(p).isFile() } catch { return false } }

/** 더할 수 없는 폴더들 (적힌 자리와 실제 자리 모두) */
export interface Bans { home: string[]; login: string[]; config: string[]; app: string[]; /** 앱의 작업 폴더: 읽기로만 더한다 */ work: string[]; /** 대화들의 임시 폴더: 그 안도 거절 */ temp: string[]; /** 벽이 통째로 닫는 곳과 함께 쓰는 임시 폴더: 같거나 품으면 거절 */ roots: string[] }
export function bansOf(o: { home?: string; env?: NodeJS.ProcessEnv; configDir: string; appRoots: string[]; work?: string[] }): Bans {
  const home = o.home ?? os.homedir(), temp = tempsOf(), both = (ps: string[]) => [...new Set(ps.flatMap((p) => [path.resolve(p), real(p)]))]
  return { home: both([home]), login: both(homeDenied(home, o.env)), config: both([o.configDir]), app: both(o.appRoots), work: both(o.work ?? []), temp: both(temp), roots: both([...wallRoots(home), '/tmp', '/private/var/tmp', os.tmpdir(), ...temp]) }
}

/** 폴더 안에 앱 저장소의 복사본이 있는가. 깊이는 가리지 않고 폴더 COPY_MAX개까지 본다. 다 보지 못하면 'many': 없다고 보지 않는다. .git과 node_modules의 안은 보지 않는다 */
const COPY_MAX = 10_000
type Copies = 'yes' | 'no' | 'many'
async function appCopyIn(dir: string): Promise<Copies> {
  const todo = [dir]
  for (let seen = 0; todo.length; seen++) {
    if (seen >= COPY_MAX) return 'many'
    const d = todo.pop()!
    const list = await fs.promises.readdir(d, { withFileTypes: true }).catch((): fs.Dirent[] => []) // 읽지 못하는 폴더: 에이전트도 읽지 못한다
    if (d !== dir && list.some((e) => e.name.toLowerCase() === 'agents.md') && isAppRepo(d)) return 'yes'
    for (const e of list) if (e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules') todo.push(path.join(d, e.name))
  }
  return 'no'
}
/** 훑은 결과를 기억한다. 훑는 것은 폴더를 추가할 때 · 대화를 열 때 · 설정 화면을 열 때뿐이다. 그사이 생긴 복사본을 파일 도구로 고치는 것은 inAppCopy가 막는다 (agentLent.ts) */
const COPY_KEEP_MS = 30_000
const copies = new Map<string, { at: number; found: Copies }>()
/** 「읽기와 수정」 폴더들을 훑어 둔다 (서버를 멈추지 않게 비동기로). 잠깐 전에 훑었으면 그대로 쓴다. 아래의 판정은 훑어 둔 결과만 본다 */
export async function scanCopies(dirs: string[], fresh?: boolean): Promise<void> {
  await Promise.all(dirs.map(async (dir) => {
    if (!fresh && Date.now() - (copies.get(dir)?.at ?? 0) < COPY_KEEP_MS) return
    const found = await appCopyIn(dir)
    copies.set(dir, { at: Date.now(), found })
  }))
}
/** 추가한 폴더 가운데 훑을 것 */
export const scanAdded = (all: EnvFolders, own: AddedFolder[] = []): Promise<void> => scanCopies([...CHAT_ENVS.flatMap((e) => all[e] ?? []), ...own].filter((f) => f.access === 'write').map((f) => f.path))
/** 「읽기와 수정」으로 더할 수 없으면 그 까닭: 앱 저장소를 고치면 보호 파일의 확인 카드를 거치지 않는다 (12/25). 읽기는 된다 */
export function writeRefusal(dir: string, bans: Bans): string | undefined {
  if (inAppCopy(dir) || bans.work.some((w) => within(dir, w))) return t('앱 저장소나 그 복사본이라 「읽기」로만 추가할 수 있습니다. 앱은 앱 개발 대화가 자기 작업 폴더에서 수정합니다', "This is the app's repository or a copy of it, so it can only be added as read only. App development conversations edit the app in their own work folder")
  const copy = bans.work.some((w) => within(w, dir)) ? 'yes' : copies.get(dir)?.found
  if (copy === 'many') return t('안에 폴더가 너무 많아 앱 저장소의 복사본이 있는지 다 보지 못했습니다. 더 안쪽 폴더를 고르거나 「읽기」로 추가하세요', "There are too many folders inside to check for a copy of the app's repository. Pick a folder further inside, or add it as read only")
  if (copy === 'yes') return t('안에 앱 저장소나 그 복사본이 있어 「읽기」로만 추가할 수 있습니다. 더 안쪽 폴더를 고르세요', "The app's repository or a copy of it is inside, so this can only be added as read only. Pick a folder further inside")
  return undefined
}

/** 이 폴더(링크를 푼 자리)를 더할 수 없으면 그 까닭. 금지된 폴더의 안이어도, 그것을 품어도 거절한다 */
export function refusal(dir: string, bans: Bans): string | undefined {
  const inside = (l: string[]) => l.some((b) => within(dir, b)), holds = (l: string[]) => l.some((b) => within(b, dir))
  if (inside(bans.login)) return t('로그인 정보나 열쇠가 든 폴더라 추가할 수 없습니다', 'This folder holds logins or keys, so it cannot be added')
  if (inside(bans.config)) return t('앱의 설정과 대화 기록이 든 폴더라 추가할 수 없습니다', "This folder holds the app's settings and conversations, so it cannot be added")
  if (inside(bans.app)) return t('지금 도는 앱의 폴더라 추가할 수 없습니다', 'The app is running from this folder, so it cannot be added')
  if (inside(bans.temp)) return t('대화들이 함께 쓰는 임시 폴더라 추가할 수 없습니다', 'Conversations keep their temporary files in this folder, so it cannot be added')
  if (holds(bans.home)) return t('홈 폴더 전체는 추가할 수 없습니다. 그 안의 폴더를 고르세요', 'The whole home folder cannot be added. Pick a folder inside it')
  if (holds(bans.login)) return t('안에 로그인 정보나 열쇠가 든 폴더가 있어 추가할 수 없습니다. 더 안쪽 폴더를 고르세요', 'A folder inside holds logins or keys, so this one cannot be added. Pick a folder further inside')
  if (holds(bans.config)) return t('안에 앱의 설정 폴더가 있어 추가할 수 없습니다. 더 안쪽 폴더를 고르세요', "The app's settings folder is inside, so this one cannot be added. Pick a folder further inside")
  if (holds(bans.app)) return t('안에 지금 도는 앱의 폴더가 있어 추가할 수 없습니다. 더 안쪽 폴더를 고르세요', 'The running app is inside, so this one cannot be added. Pick a folder further inside')
  if (holds(bans.roots)) return t('다른 사용자나 다른 프로그램의 파일이 함께 있는 폴더라 추가할 수 없습니다. 더 안쪽 폴더를 고르세요', 'Other users or programs keep files in this folder too, so it cannot be added. Pick a folder further inside')
  return undefined
}

/** 에이전트가 청하기에는 너무 넓은 폴더(링크를 푼 자리)면 그 까닭: 홈 바로 아래의 폴더, 클라우드 폴더와 바깥 디스크의 뿌리. 사용자가 설정에서 직접 더하는 것은 막지 않는다 */
export function tooWide(dir: string, homes: string[]): string | undefined {
  const up = path.dirname(dir), wide = up === '/Volumes' || homes.some((h) => {
    const cloud = path.join(h, 'Library/CloudStorage'), apple = path.join(h, 'Library/Mobile Documents'), drive = path.join(apple, 'com~apple~CloudDocs')
    // 구글 드라이브는 계정 폴더 바로 아래가 「내 드라이브」이고, iCloud Drive 바로 아래에 문서 · 데스크탑이 놓인다
    return up === h || [cloud, apple].includes(dir) || [cloud, apple, drive].includes(up) || (path.dirname(up) === cloud && path.basename(up).startsWith('GoogleDrive'))
  })
  return wide ? t('개인 파일이 두루 든 넓은 폴더라 에이전트가 청할 수 없습니다. 필요한 것이 든 더 안쪽 폴더를 청해야 합니다. 이 폴더가 꼭 필요하면 사용자가 설정 › 에이전트 › 환경에서 직접 추가합니다', 'This folder is too wide for an agent to ask for: it holds personal files of many kinds. Ask for the folder further inside that holds what is needed. If this folder itself is needed, only the user can add it, in Settings › Agents › Environments') : undefined
}

/** 더할 폴더 하나를 본다: 링크를 풀고, 더할 수 없으면 까닭과 함께 던진다. 사용자가 고르든 에이전트가 청하든 이 함수를 거친다. asked = 에이전트가 청한 것 (청할 때와 답할 때) */
export async function checkFolder(raw: string, access: AddedFolder['access'], env: ChatEnv, bans: Bans, asked = false): Promise<AddedFolder> {
  const s = raw.trim().replace(/^~(?=\/|$)/, bans.home[0]!), at = path.isAbsolute(s) ? realPlace(s) : null
  if (!at) throw new WorkbenchError(400, t('폴더의 절대 경로를 적으세요', 'Give the absolute path of a folder'))
  const why = refusal(at, bans) ?? (asked ? tooWide(real(at), bans.home) : undefined)
  if (why) throw new WorkbenchError(400, why)
  if (!isDir(at)) throw new WorkbenchError(400, t('그 자리에 폴더가 없습니다', 'There is no folder at that place'))
  if (env === 'central' && access === 'write') throw new WorkbenchError(400, t('중앙 대화는 폴더를 수정하지 않습니다. 「읽기」로 추가하세요', 'Central conversations do not edit folders. Add it as read only'))
  if (access === 'write') await scanCopies([real(at)], true)
  const app = access === 'write' ? writeRefusal(real(at), bans) : undefined
  if (app) throw new WorkbenchError(400, app)
  return { path: real(at), access }
}

/** 더한 폴더를 지금 쓸 수 없으면 그 까닭: 없어졌거나, 그사이 링크로 바뀌었거나, 더할 수 없는 폴더가 되었다 */
export function folderProblem(f: AddedFolder, bans: Bans): string | undefined {
  if (!isDir(f.path)) return t('폴더가 없습니다', 'The folder does not exist')
  if (real(f.path) !== f.path) return t('폴더가 다른 곳을 가리키는 링크로 바뀌었습니다. 제거하고 다시 추가하세요', 'The folder is now a link to another place. Remove it and add it again')
  return refusal(f.path, bans) ?? (f.access === 'write' && !tooMany(f) ? writeRefusal(f.path, bans) : undefined)
}
/** 추가한 뒤에 안의 폴더가 너무 많아졌거나 아직 훑지 않았는가: 빼지 않고 「읽기」로 낮춘다 */
const tooMany = (f: AddedFolder): boolean => f.access === 'write' && (copies.get(f.path)?.found ?? 'many') === 'many'
export const loweredWhy = (f: AddedFolder): string | undefined => tooMany(f) ? t('안에 폴더가 너무 많아 앱 저장소의 복사본이 있는지 다 보지 못했습니다. 지금은 「읽기」로만 씁니다', "There are too many folders inside to check for a copy of the app's repository, so it is read only for now") : undefined

/** 적힌 경로가 writes 안에 놓인 링크를 거치는가: 거기에 쓸 수 있는 대화가 그 링크를 바꿔 놓을 수 있다 */
function viaLinkIn(p: string, writes: string[]): boolean {
  if (!writes.length) return false
  for (let at = path.resolve(p); at !== path.dirname(at); at = path.dirname(at)) {
    let link = false
    try { link = fs.lstatSync(at).isSymbolicLink() } catch { /* 없는 자리 */ }
    const spot = path.join(real(path.dirname(at)), path.basename(at))
    if (link && writes.some((w) => within(spot, w))) return true
  }
  return false
}

/**
 * 대화 하나의 폴더: 앱이 정한 읽는 폴더(base)와 사용자가 더한 것 가운데 지금 쓸 수 있는 것. 둘 다에 있으면 사용자가 고른 「읽기와 수정」을 따른다.
 * 경로의 차례는 늘 같다 (프로젝트의 차례를 바꿔도 프롬프트가 그대로이게).
 * more는 다른 것이 이미 여는 자리와, 이 대화가 고치는 폴더 안의 자리(고치는 범위가 줄지 않게), 로그인 · 앱 설정 폴더를 품거나 그 안인 자리를 빼고 연다.
 * base 가운데 벽의 뿌리와 같거나 그것을 품은 폴더, 「읽기와 수정」 폴더(writes: 모든 환경의 것) 안의 링크를 거치는 폴더는 뺀다
 */
export function chatFoldersOf(o: { base: string[]; more?: string[]; files?: string[]; added: AddedFolder[]; bans: Bans; writes?: string[]; roots?: string[] }): ChatFolders {
  const ok = o.added.filter((f) => !folderProblem(f, o.bans)), of = (a: AddedFolder['access']) => ok.filter((f) => (tooMany(f) ? 'read' : f.access) === a).map((f) => f.path)
  const write = [...new Set(of('write'))].sort(), lowered = ok.flatMap((f) => { const why = loweredWhy(f); return why ? [{ path: f.path, why }] : [] })
  const open = (ds: string[]) => ds.filter((d) => !viaLinkIn(d, o.writes ?? [])).map(real).filter((d) => !o.bans.roots.some((b) => within(b, d)))
  const read = [...new Set([...open(o.base), ...of('read')])].filter((d) => !write.includes(d)).sort(), secret = [...o.bans.login, ...o.bans.config]
  const more = [...new Set(open(o.more ?? []))].filter((d) => ![...read, ...write].some((x) => within(d, x)) && !secret.some((x) => within(d, x) || within(x, d))).sort()
  return { read, write, files: [...new Set((o.files ?? []).map(real))], ...(more.length && { more }), ...(o.roots?.length && { roots: [...new Set(o.roots.map(real))].sort() }), ...(lowered.length && { lowered }) }
}

/** more의 한 폴더가 작업 폴더를 품을 때 하나씩 막는 곁 폴더의 한도: 격리 설정은 명령 줄로 넘어가 길이에 한도(1MB)가 있다 */
const SIDE_MAX = 300
/** 이 대화의 작업 폴더에 맞춘다: 곁 폴더가 너무 많은 more는 열지 않는다. 「읽기와 수정」 폴더 안의 「읽기」 폴더가 작업 폴더를 품으면, 바깥 폴더는 이 대화에서 「읽기」다 (그 사이를 하나씩 막으면 새로 생기는 것을 놓친다) */
export function foldersAt(f: ChatFolders, at: string): ChatFolders {
  const cwd = real(at), more = f.more?.filter((d) => around(d, [cwd, ...f.write]).length <= SIDE_MAX)
  if (more && more.length < f.more!.length) return foldersAt({ ...f, more }, at)
  const out = f.write.filter((w) => f.read.some((r) => below(r, w) && below(cwd, r)))
  if (!out.length) return f
  const why = t('안의 「읽기」 폴더에 이 대화의 작업 폴더가 있어, 이 대화에서는 「읽기」로만 씁니다', "A Read folder inside it holds this conversation's work folder, so it is read only in this conversation")
  return { ...f, read: [...f.read, ...out], write: f.write.filter((w) => !out.includes(w)), lowered: [...(f.lowered ?? []), ...out.map((p) => ({ path: p, why }))] }
}
/** 열어 둔 에이전트를 다시 열어야 할 만큼 달라졌는가: 읽고 쓰는 폴더만 견준다 (스킬 폴더나 다른 환경의 폴더가 바뀐 것으로는 다시 열지 않는다) */
export const sameAccess = (a: ChatFolders, b: ChatFolders): boolean => JSON.stringify([a.read, a.write, a.more ?? []]) === JSON.stringify([b.read, b.write, b.more ?? []])
/** 작업 폴더가 벽이 통째로 닫는 곳과 같거나 그것을 품는가 (홈에서 연 프로젝트): 그 안을 열면 벽이 남지 않는다 */
export const holdsWall = (cwd: string): boolean => wallRoots().some((r) => within(r, real(cwd)))

/** 전에 있던 폴더를 잃었는가 (뺐거나, 「읽기와 수정」이 「읽기」가 됨): 열어 둔 에이전트를 닫는다 */
export const foldersLost = (was: ChatFolders, now: ChatFolders): boolean =>
  // 바깥 폴더에 합쳐졌으면 잃지 않았다. 그 사이에 「읽기」 폴더가 끼면 수정은 잃었다
  was.write.some((d) => !now.write.includes(d) && !now.write.some((x) => below(d, x) && !now.read.some((r) => within(d, r) && below(r, x)))) || [...was.read, ...(was.more ?? [])].some((d) => ![...now.read, ...now.write, ...(now.more ?? [])].some((x) => within(d, x)))

/** 홈에서 명령이 돌려면 읽어야 하는 도구 폴더. 여기에 있는 것 가운데 이 컴퓨터에 있는 것만 연다 */
const TOOL_DIRS = ['.local/share/uv/python', '.local/share/uv/tools', '.local/pipx', '.local/share/pipx', '.local/share/gem/ruby', '.gem/ruby', '.local/share/mise/installs', '.local/share/pnpm', '.local/share/fonts', '.local/lib',
  '.elan', '.rustup', '.cargo/registry', '.cargo/git', '.nvm/versions', '.volta', '.bun', '.pyenv', '.rbenv', '.asdf', '.sdkman/candidates', '.juliaup', '.julia/juliaup', '.julia/packages', '.julia/artifacts', '.julia/compiled', '.julia/registries', '.julia/environments',
  '.opam', '.ghcup', '.npm-global', 'go/bin', 'go/pkg', 'miniconda3', 'miniforge3', 'mambaforge', 'anaconda3', '.TinyTeX',
  'Library/TinyTeX', 'Library/texlive', 'Library/texmf', 'Library/Fonts', 'Library/Python', 'Library/pnpm', 'Library/Caches/ms-playwright', '.cache/ms-playwright',
  // Corepack이 받은 pnpm · yarn을 두는 곳: 닫으면 받아 둔 판이 있어도 pnpm이 EPERM으로 시작하지 못한다
  '.cache/node/corepack']

let texAt: { path: string; root: Promise<string | undefined> } | undefined
/** 이 컴퓨터의 TeX 뿌리 (kpsewhich에게 묻는다). PATH가 바뀔 때만 다시 묻는다 */
function texRootHere(): Promise<string | undefined> {
  const PATH = withTinyTex(processTexEnv())
  if (texAt?.path !== PATH) texAt = { path: PATH, root: new Promise((ok) => { execFile('kpsewhich', ['-var-value=SELFAUTOPARENT'], { env: { ...process.env, PATH }, timeout: 10_000 }, (e, out) => ok(e ? undefined : out.split('\n')[0]?.trim() || undefined)) }) }
  return texAt.root
}

/** 앱이 늘 여는 도구 폴더: 아는 이름, TeX, PATH의 폴더 가운데 홈에 있는 것. 열쇠 · 앱 설정 · 도는 앱의 폴더와 그것을 품은 폴더는 열지 않는다 */
export async function toolFolders(o: { home?: string; env?: NodeJS.ProcessEnv; configDir: string; appRoots?: string[]; texRoot?: () => Promise<string | undefined> }): Promise<string[]> {
  const home = o.home ?? os.homedir(), env = o.env ?? process.env, bans = bansOf({ home, env, configDir: o.configDir, appRoots: o.appRoots ?? [] })
  const fine = (d: string) => isDir(d) && !refusal(real(d), bans)
  const tex = await (o.texRoot ?? texRootHere)()
  const bins = (env.PATH ?? '').split(path.delimiter).filter((d) => path.isAbsolute(d) && isDir(d)).map(real)
  // PATH의 bin 옆에 lib가 있으면 그 언어의 뿌리다 (conda · venv · node). git 저장소의 bin은 그 폴더만
  const roots = bins.map((d) => { const up = path.dirname(d); return path.basename(d) === 'bin' && isDir(path.join(up, 'lib')) && !fs.existsSync(path.join(up, '.git')) && fine(up) ? up : d })
  const all = [...new Set([...TOOL_DIRS.map((d) => path.join(home, d)), ...(tex ? [tex] : []), ...roots].filter(fine).map(real))].filter((d) => within(d, real(home)))
  return all.filter((d) => !all.some((x) => x !== d && within(d, x)))
}

/** 셸과 파일 도구가 함께 쓰는 벽 하나 */
export interface Wall {
  /** 격리가 더 닫을 곳과 그 안에서 다시 열 곳 (denyRead · allowRead) */
  closed: string[]; opened: string[]
  /** 격리가 더 쓸 수 있는 곳 · 쓰지 못할 곳 */
  allowWrite: string[]; denyWrite: string[]
  /** Claude Code에 함께 보는 폴더로 넘길 것 (파일 도구가 읽을 수 있는 곳. 넘기면 쓰기도 열리므로 denyWrite로 막는다) */
  dirs: string[]
  /** 파일 도구가 읽을 수 있는 곳 · 고칠 수 있는 더한 폴더 (agentPolicy.ts) */
  open: string[]; write: string[]
  /** 파일 도구의 읽기 거절 규칙: 함께 쓰는 임시 폴더는 열되(셸이 $TMPDIR에 쓴 것을 본다) 그 안의 다른 대화 폴더는 닫는다 */
  rules: string[]
  /** 이 대화의 임시 폴더 (CLAUDE_CODE_TMPDIR) */
  temp?: string
}

/** 대화들의 임시 폴더: Claude Code가 함께 쓰는 것 · 앱이 대화마다 두는 것의 위 폴더 (ownTemp) */
export const sharedTemp = (uid = process.getuid?.() ?? 0) => `/private/tmp/claude-${uid}`
const ownTemps = (uid = process.getuid?.() ?? 0) => `/private/tmp/rw-${uid}`
const tempsOf = () => [sharedTemp(), ownTemps()]
/** 옮기지 못하게 할 폴더 안에서 막는 이름: 그 이름을 막으면 격리가 위 폴더들을 옮기거나 지우는 것도 막는다 (agentCache.ts KEEP과 같은 길) */
const PIN = '.rw-keep'
/** 닫은 홈 안에서 git이 읽는 설정 */
const GIT_FILES = ['.gitconfig', '.config/git', '.gitignore', '.gitignore_global']
/** git이 로그인을 평문으로 두는 파일 (credential.helper store): 설정 폴더는 읽어도 이 파일은 닫는다. 링크면 실제 자리도, 맥 디스크는 대소문자를 가리지 않으므로 모든 꼴로 */
const gitLogins = (home: string, env: NodeJS.ProcessEnv = process.env) => {
  const dirs = [path.join(home, '.config/git'), ...(env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME) ? [path.join(env.XDG_CONFIG_HOME, 'git')] : [])]
  const at = dirs.flatMap((d) => [d, real(d)]).map((d) => path.join(d, 'credentials'))
  return [...new Set([...at, ...at.map(real)])]
}
/** Xcode의 git이 실제 프로그램을 찾은 결과를 두는 파일: 닫으면 git을 부를 때마다 오래 걸린다 */
const XCRUN = '/private/var/folders/*/*/T/xcrun_db'

/** 폴더 하나에서 keep을 품은 줄기를 빼고 남는 폴더 (읽는 폴더가 고치는 폴더를 품을 때 그 곁만 쓰지 못하게) */
function around(dir: string, keep: string[]): string[] {
  if (keep.some((k) => within(dir, k))) return []
  if (!keep.some((k) => within(k, dir))) return [dir]
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => around(path.join(dir, e.name), keep)) } catch { return [] }
}
/** a가 b 안인가 (같으면 아니다) */
const below = (a: string, b: string) => within(a, b) && !within(b, a)

/** 대화 하나의 벽. folders가 없거나 맥이 아니면 벽이 없다 (전과 같다). 격리를 띄울 수 있는지는 sandboxFor가 본다 */
export function wallFor(o: { cwd: string; configDir: string; folders: ChatFolders | undefined; tools: string[]; readOnly: boolean; /** 앱의 도구 캐시: 이 작업 폴더의 Lean 꾸러미 폴더 (agentCache.ts). 쓰기는 sandboxFor가 연다 */ cache?: string; temp?: string; account?: string; /** git의 설정이 가리키는 파일 (gitFiles) */ gits?: string[]; home?: string; env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; uid?: number }): Wall | undefined {
  if (!o.folders || (o.platform ?? process.platform) !== 'darwin') return undefined
  const home = real(o.home ?? os.homedir()), cwd = real(o.cwd), shared = sharedTemp(o.uid), folders = foldersAt(o.folders, cwd)
  const login = homeDenied(home, o.env, o.account).map(real), config = real(o.configDir)
  // 벽이 전에 막던 곳을 다시 열지 않는다. 작업 폴더만은 앱 설정 폴더 안이어도 연다 (떼어 낸 clone, 앱 저장소 없는 앱의 중앙 폴더)
  const kept = (d: string) => !login.some((x) => isInside(x, d)) && (d === cwd || !isInside(config, d))
  const added = o.readOnly ? [] : folders.write, read = [...folders.read, ...(folders.more ?? []), ...(o.readOnly ? folders.write : [])]
  // 작업 폴더 밖의 git 폴더는 이 폴더를 되가리킬 때만 연다: 꾸민 .git 파일로 다른 폴더를 열지 못하게
  const { gitDir, commonDir } = ownGitDirs(cwd)
  // 작업 폴더가 more에 든 저장소의 worktree면, 본체의 .git은 전처럼 sandboxFor가 정한 대로 둔다: 읽게 된 것 때문에 커밋이 막히지 않게
  const repo = [gitDir, commonDir].filter((d): d is string => !!d && !isInside(cwd, d)).map(real)
  const shell = [...new Set([cwd, ...repo, ...read, ...added, ...o.tools])].filter(kept)
  const cache = o.cache ? [real(o.cache)].filter(kept) : []
  const reads = [...new Set([...read.filter(kept), ...o.tools, ...folders.files])]
  // 「읽기와 수정」 폴더 안의 읽는 폴더는 통째로 읽기만 한다. 그 안에 또 추가한 「읽기와 수정」도 같다
  const nested = (d: string) => added.some((w) => below(d, w))
  const shut = reads.filter((d) => nested(d) && !within(d, cwd))
  const write = added.filter((w) => !shut.some((d) => within(w, d)))
  const seen = reads.flatMap((d) => shut.includes(d) ? [d] : around(d, [cwd, ...(folders.more?.includes(d) ? repo : []), ...write.filter((w) => !below(d, w)), ...cache]))
  // 대화들의 뿌리가 이 대화가 쓰는 폴더 안에 있으면, 내용은 두고 그 폴더를 옮기거나 바꿔 놓는 것만 막는다. 이 대화의 임시 폴더도 같다
  const pins = [...new Set([...[cwd, ...(folders.roots ?? [])].filter((d) => [...(o.readOnly ? [] : [cwd]), ...write].some((w) => below(d, w))), ...(o.temp ? [o.temp] : [])])].map((d) => path.join(d, PIN))
  const gits = GIT_FILES.map((f) => path.join(home, f)), temps = [shared, ...(o.temp ? [o.temp] : [])]
  // 떼어 낸 앱 작업 폴더의 대화는 PATH 맨 앞이 도는 앱의 boxbin이다 (gitBoxEnv). 도는 앱의 폴더는 닫은 채 그 git 파일 하나만 셸에 읽기로 연다
  const wrapper = appBoxOn(o.platform) && isClone(cwd) ? GIT_WRAPPER.filter(kept) : []
  const logins = gitLogins(home, o.env), shutLogins = logins.flatMap((p) => [p, path.join(path.dirname(p), path.basename(p).replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`))])
  return {
    closed: [...wallRoots(home), `${shared}/-*`, ...shutLogins],
    opened: [...new Set([...shell, ...cache, ...gits, ...gits.map(real).filter(kept), ...(o.gits ?? []).filter(kept), ...wrapper, ...temps, XCRUN])].filter((p) => !logins.some((x) => x.toLowerCase() === p.toLowerCase())),
    allowWrite: [...write, ...(o.temp ? [o.temp] : [])], denyWrite: [...seen.filter((d) => !isInside(cwd, d)), ...pins, ...shutLogins],
    // 차례를 늘 같게: Claude Code가 이 경로들을 자기 프롬프트에 적어, 차례가 바뀌면 캐시가 깨진다
    dirs: [...[...new Set([...seen.filter(isDir), ...write])].sort(), ...cache, ...temps], rules: [`Read(/${shared}/-*)`, `Read(/${shared}/-*/**)`, ...logins.map((p) => `Read(/${p})`)], open: [...shell, ...cache, ...folders.files, ...temps], write, ...(o.temp && { temp: o.temp }),
  }
}

/**
 * 이 대화의 임시 폴더 자리. 이름은 세션 id를 줄인 10글자다: Claude Code는 <이 폴더>/claude-<사용자 번호>가 44바이트를 넘으면
 * 알리지 않고 $TMPDIR을 모두 함께 쓰는 /tmp/claude-<사용자 번호>로 되돌린다 (소켓 경로의 한도, 2.1.291에서 읽음).
 * 세션 id를 그대로 쓰던 때는 67바이트라 대화들이 같은 이름의 파일을 서로 덮어썼다. 사용자 번호가 다섯 자리부터면 이 이름으로도 넘는다
 */
export const ownTempPath = (session: string, uid?: number) => path.join(ownTemps(uid), crypto.createHash('sha256').update(session).digest('hex').slice(0, 10))

/** 이 대화만의 임시 폴더를 만든다: 다른 대화의 도구 출력을 읽지 못하게. 남이 먼저 만든 자리면 쓰지 않는다 */
export function ownTemp(session: string): string | undefined {
  const uid = process.getuid?.(), base = ownTemps(), dir = ownTempPath(session)
  try {
    for (const d of [base, dir]) {
      try { fs.mkdirSync(d, { mode: 0o700 }) } catch (e) { if (!(e instanceof Error && 'code' in e && e.code === 'EEXIST')) throw e }
      const st = fs.lstatSync(d)
      if (!st.isDirectory() || st.uid !== uid || (st.mode & 0o077) !== 0) return undefined
    }
    return dir
  } catch { return undefined }
}

/** 이 대화에 벽이 서는가: 맥에서 격리를 띄울 수 있고, 앱 고치기 대화면 떼어 낸 작업 폴더일 때 */
export const walls = (cwd: string, app: boolean) => wallsHere() && (!app || boxedClone(cwd))
/** 이 컴퓨터가 벽을 세울 수 있는가 */
export const wallsHere = () => process.platform === 'darwin' && process.env.RW_AGENT_SANDBOX !== '0' && sandboxReady().ready

/** 이 대화와 상관없는 프로젝트 · 앱 코드도 읽을 수 있음을 알리는 한 문장. 경로는 여기에 적지 않는다 (Claude Code는 additionalDirectories로 받은 경로를 자기 프롬프트에 따로 적는다): 쓰지 않을 곳을 훑어 토큰을 쓰지 않게 */
export const MORE = "Other projects, the library and the app's code are readable too, but only when the work needs it: never search them whole, and use the workbench search tools first."
/** 에이전트에게 미리 알리는 읽는 폴더 (막힐 읽기를 헛되이 되풀이하지 않게). 벽이 서는 대화에만 준다. tools = 파일 도구로만 읽는 폴더 가운데 알릴 것 */
export function wallBrief(app: boolean, readOnly: boolean, f: ChatFolders, tools: string[] = [], ask = true): string {
  const list = [...f.write.map((d) => `${d}${readOnly ? '' : app ? ' (read and write)' : ' (read; write with shell commands)'}`), ...f.read]
  return `Reading files, in the shell and with the file tools, works only in the work folder, $TMPDIR, system and tool folders${list.length ? `, and these folders of your environment: ${list.join(', ')}` : ''}.${f.more?.length ? ` ${MORE}` : ''}${tools.length ? ` With the Read tool only (not the shell): ${tools.join(', ')}.` : ''}${f.lowered?.length ? ` Added as read and edit but read only now, so do not write there: ${f.lowered.map((x) => x.path).join(', ')}.` : ''} ${ask ? 'If you need another folder, call env_request with it and the reason, and go on with other work: the user answers on a card. Do not look for another way.' : 'No other folder can be opened. Do not look for another way.'}`
}

/** 벽을 세우지 못해 대화를 열지 않은 것: 까닭은 글에 있고, 에이전트의 비정상 종료가 아니다 */
export class WallError extends WorkbenchError {}

/**
 * 실행기가 부르는 것: 격리가 실제로 걸릴 대화에만 벽을 만든다 (도구 폴더 · 이 대화의 임시 폴더 · 더한 폴더의 훅까지).
 * 이 대화의 임시 폴더를 둘 수 없으면 대화를 열지 않고 까닭을 알린다: 함께 쓰는 폴더로 물러서면 다른 대화의 출력이 보인다
 */
export async function wallForRun(input: Pick<RunInput, 'cwd' | 'folders' | 'appChat' | 'central' | 'write' | 'env'>, configDir: string, session: string, cache?: string, agent: 'claude' | 'codex' = 'claude'): Promise<Wall | undefined> {
  if (!input.folders || !walls(input.cwd, !!input.appChat)) return undefined
  const old = agent === 'claude' ? claudeTooOld() : undefined
  if (old) throw new WallError(409, t(`이 대화를 격리하려면 Claude Code ${WALL_CLAUDE} 이상이 필요합니다. 지금은 ${old}입니다. Claude Code를 업데이트한 뒤 다시 보내세요`, `Isolating this conversation needs Claude Code ${WALL_CLAUDE} or later; this computer has ${old}. Update Claude Code, then send again`))
  const temp = ownTemp(session), account = input.env?.CLAUDE_CONFIG_DIR
  if (!temp) throw new WallError(409, t(`이 대화의 임시 폴더를 만들지 못해 열지 않았습니다. ${ownTemps()} 폴더가 내 것이고 나만 쓸 수 있는지 확인하세요`, `Could not make this conversation's temporary folder, so it was not opened. Check that ${ownTemps()} belongs to you and only you can use it`))
  const cwd = realAt(input.cwd), others = [cwd, ...input.folders.read, ...(input.folders.more ?? []), ...input.folders.write, ...(input.folders.roots ?? []), ...(cache ? [realAt(cache)] : [])]
  const wall = wallFor({ cwd: input.cwd, configDir, folders: input.folders, tools: await toolFolders({ configDir, appRoots: [appFile('')] }), readOnly: input.write === 'read' || !!input.central, gits: [...await gitFiles(input.cwd, others), ...publicEmailFile().flatMap((p) => [p, real(p)])], temp, ...(cache && { cache }), ...(account && { account }) })
  return wall && { ...wall, denyWrite: [...new Set([...wall.denyWrite, ...await hooksOf([cwd, ...wall.write])])] }
}

/**
 * git의 사용자 설정이 읽는 파일들: include로 이어진 설정, core.excludesFile, commit.template. 폴더는 열지 않는다.
 * 에이전트가 쓸 수 있는 폴더(agents)에 든 설정이 하나라도 끼어 있으면 아무것도 더 열지 않는다: 그 파일이 여는 자리를 정하게 된다
 */
export async function gitFiles(cwd: string, agents: string[], home = os.homedir(), env?: Record<string, string>): Promise<string[]> {
  const out = await git(cwd, ['config', '--global', '--list', '--show-origin', '--includes', '-z'], env && { env }).catch(() => '')
  const cells = out.split('\0'), theirs = (p: string) => agents.some((d) => within(p, d) || within(real(p), d))
  const from = new Set<string>(), named = new Set<string>()
  for (let i = 0; i + 1 < cells.length; i += 2) {
    const origin = cells[i]!.replace(/^file:/, ''), cut = cells[i + 1]!.indexOf('\n')
    if (cells[i] !== origin && path.isAbsolute(origin)) from.add(origin)
    if (cut > 0 && ['core.excludesfile', 'commit.template'].includes(cells[i + 1]!.slice(0, cut))) named.add(cells[i + 1]!.slice(cut + 1).replace(/^~(?=\/)/, home))
  }
  if ([...from].some(theirs)) return []
  return [...new Set([...from, ...[...named].filter((p) => path.isAbsolute(p) && !theirs(p))].filter(isFile).flatMap((p) => [p, real(p)]))]
}

/** 폴더의 git이 실제로 쓰는 훅 폴더 (core.hooksPath를 git이 푼 값, 실제 자리로). husky처럼 이름이 _ 면 그 위 폴더까지 */
export async function hooksOf(dirs: string[]): Promise<string[]> {
  const at = (await Promise.all(dirs.map((d) => git(d, ['rev-parse', '--path-format=absolute', '--git-path', 'hooks']).catch(() => '')))).filter((d) => d && d !== '/dev/null')
  return at.flatMap((d) => [real(d), ...(path.basename(d) === '_' ? [real(path.dirname(d))] : [])])
}
