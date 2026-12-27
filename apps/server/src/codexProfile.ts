/**
 * 환경의 범위를 Codex의 권한 묶음으로 옮긴다 (명세 138 PR 4). 범위는 다시 계산하지 않는다: envFolders.ts의 벽(Wall)과 agentSandbox.ts의 격리 설정(SandboxPlan)이 정한 목록을 Codex의 말로 바꿀 뿐이다.
 * Codex는 더 안쪽 경로의 값을 따르고, 같은 경로면 deny > read보다 write 순으로 본다. 읽기 · 쓰기에는 무늬(*)를 쓰지 못하고 막기에만 쓴다.
 * Claude와 다른 것:
 * - `.git`은 읽기만 한다. 커밋은 앱의 도구가 한다 (codexCommit.ts). 그래서 worktree의 본체도 쓰기로 열지 않는다.
 * - 작업 폴더 안의 다른 `.git`은 읽지도 못한다 (로그인이 적혀 있을 수 있다).
 * - 연구 저장소의 `workbench/`는 읽기만 한다. Claude 대화는 명령 글의 판정이 막던 것이다 (core NEVER workbench-write).
 * - 저장소 맨 위의 나머지 닫힌 폴더(agentResearchWrite.ts CLOSED_TOP)도 읽기만 한다. Claude는 쓰기 도구에만 닫는데, Codex의 묶음은 고치기와 셸을 가르지 못해 셸도 쓰지 못한다.
 * - 작업 폴더를 품은 「읽기와 수정」 폴더는 읽기만 한다. 무늬로는 이 대화의 저장소만 빼고 막을 수 없다.
 * - 앱 고치기의 보호 경로는 읽기만 한다. 격리된 Codex의 고치기는 묻지 않아, 보호 경로의 카드도 뜨지 않는다.
 * - 안쪽 `.git`은 연구 대화에서 대화를 열 때 찾아 하나씩 막는다 (codexInner.ts, 12/25 사용자). 앱 고치기 대화와, 다 찾지 못한 대화는 무늬로 막는다: 새 안쪽 저장소도 막지만, Codex가 무늬에 맞을 수 있는 폴더를 모두 묶어 폴더의 이름을 바꾸거나 폴더를 지우지 못한다 (파일은 된다).
 * - 접속을 물을 길이 없다: 열 곳은 대화를 열 때 정한다 (envNet.ts openNet).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { within } from './agentPlaces.js'
import { CLOSED_TOP } from './agentResearchWrite.js'
import { gitDirsOf, ownGitDirs, type SandboxPlan } from './agentSandbox.js'
import { realAt } from './envFolderParts.js'
import { lockedGuides } from './guideLocks.js'
import type { InnerGits } from './codexInner.js'
import type { OpenNet } from './envNet.js'
import type { Wall } from './envFolders.js'

type Access = 'read' | 'write' | 'deny'
export interface CodexProfile { filesystem: Record<string, Access>; network: { enabled: boolean; allow_local_binding?: boolean; domains?: Record<string, 'allow' | 'deny'> } }

const isGlob = (p: string) => /[*?[\]{}\\]/.test(p)
const anyCase = (s: string) => s.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)
/** Codex가 다음에 열 때 격리 밖에서 읽는 자리: 설정 · 훅(.codex)과 git */
const KEPT = ['.git', '.codex']
/** 폴더 바로 안에서 대소문자를 가리지 않고 그 이름인 것들. 읽지 못하면 없음 */
const named = (dir: string, name: string): string[] => { try { return fs.readdirSync(dir).filter((n) => n.toLowerCase() === name).map((n) => path.join(dir, n)) } catch { return [] } }

/** 그 자리에 지금 듣는 값: 가장 안쪽 칸을 따른다 */
export function accessAt(map: Record<string, Access>, p: string): Access {
  let best = '', got: Access = map[':root'] ?? 'deny'
  for (const [k, v] of Object.entries(map)) if (path.isAbsolute(k) && !isGlob(k) && k.length > best.length && within(p, k)) { best = k; got = v }
  return got
}

/** 저장소의 이 경로들을 고치지 못하게 한다: 있으면 읽기만, 없으면 만들지 못한다. `~`로 시작하는 것은 저장소 밖이라 본디 닫혀 있다 */
function keep(map: Record<string, Access>, cwd: string, kept: readonly string[]): string[] {
  return kept.filter((p) => !p.startsWith('~')).flatMap((p) => {
    const at = path.join(cwd, p)
    if (!fs.lstatSync(at, { throwIfNoEntry: false })) return [path.join(cwd, anyCase(path.normalize(p).toLowerCase())).replace(/\/$/, '')].flatMap((g) => [g, `${g}/**`])
    for (const x of new Set([at.replace(/\/$/, ''), realAt(at)])) if (within(x, cwd) && accessAt(map, x) === 'write') map[x] = 'read'
    return []
  })
}

/** 옮기지 못하면 undefined (격리하지 않은 것으로 본다). shared = 대화들이 함께 쓰는 Claude Code의 임시 폴더: Codex에는 필요 없어 열지 않는다. codexHome = Codex의 로그인과 기록이 있는 폴더: 홈 밖에 두었어도 닫는다. kept = 고치지 못하게 할 저장소의 경로 (보호 목록). inner = 찾아 둔 안쪽 저장소: 없으면 무늬로 막는다 */
export function codexProfile(plan: SandboxPlan, wall: Wall, o: { cwd: string; readOnly: boolean; app: boolean; sites: OpenNet['sites']; shared?: string; codexHome?: string; kept?: readonly string[]; inner?: InnerGits }): CodexProfile | undefined {
  // 경로에 무늬 글자가 있으면 하나씩 적을 수 없다
  const inner = !o.app && !o.readOnly && o.inner && ![...o.inner.deny, ...o.inner.read, ...o.inner.missing].some(isGlob) ? o.inner : undefined
  const cwd = realAt(o.cwd), map: Record<string, Access> = { ':root': 'read' }
  const { gitDir, commonDir } = gitDirsOf(cwd), gits = [gitDir, commonDir].filter((d): d is string => !!d).map(realAt)
  const plain = (l: string[]) => l.filter((p) => !isGlob(p))
  const denied = plain(plan.filesystem.denyRead), shut = plain(plan.filesystem.denyWrite)
  for (const p of [...denied, ...(o.codexHome ? [realAt(o.codexHome)] : [])]) map[p] = 'deny'
  const opened = [...plain(wall.opened).filter((p) => p !== o.shared), path.join(realAt(os.tmpdir()), 'xcrun_db')]
  // 작업 폴더 안의 것은 작업 폴더를 따른다 (고치지 못할 자리는 아래에서 적는다)
  for (const p of opened) if (p === cwd || !within(p, cwd)) map[p] = 'read'
  // git의 설정 폴더는 벽이 여는데, git이 로그인을 적어 두는 자리가 그 안에 있다
  for (const p of opened) if (p.endsWith('/.config/git')) map[path.join(p, 'credentials')] = 'deny'
  // 쓰지 못할 칸은 그 안까지 막는다 (Codex는 더 안쪽의 쓰기를 따르므로 여기서 뺀다)
  const holds = (p: string) => p !== cwd && (within(cwd, p) || gits.some((g) => within(g, p)))
  const writes = [...(o.readOnly ? [] : [cwd]), ...plain(plan.filesystem.allowWrite).map(realAt)]
    .filter((p) => !gits.some((g) => within(p, g)) && !holds(p) && !shut.some((d) => within(p, d)))
  for (const p of writes) map[p] = 'write'
  // 고치지 못할 자리는 지금 읽히는 곳만 「읽기」로 적는다: 닫힌 곳에 적으면 거꾸로 열린다
  for (const p of [...gits, ...shut]) if (accessAt(map, p) === 'write') map[p] = 'read'
  // 이름을 이미 「읽기」로 적은 잠긴 지침의 대소문자 꼴만은 무늬로 옮기지 않는다: 여기서는 무늬가 읽기까지 막아, 에이전트가 지침을 읽지 못한다
  const readable = new Set((o.app ? [] : [cwd, ...wall.write]).flatMap(lockedGuides).filter((p) => accessAt(map, p) === 'read').map((p) => p.toLowerCase()))
  const globs: string[] = plan.filesystem.denyWrite.filter((p) => isGlob(p) && !p.includes(anyCase('.git')) && !gits.some((g) => p.startsWith(`${g}/`)) && !readable.has(p.replace(/\[([a-z])[A-Z]\]/g, '$1').toLowerCase()))
  for (const d of writes.filter((w) => w === cwd || wall.write.includes(w))) {
    for (const name of [...KEPT, ...(o.app ? [] : d === cwd ? CLOSED_TOP : ['workbench'])]) {
      const at = named(d, name)
      if (at.length) for (const p of at) map[p] = 'read'
      else globs.push(path.join(d, anyCase(name)), `${path.join(d, anyCase(name))}/**`) // 맥의 파일 이름은 대소문자를 가리지 않는다: 없는 이름은 모든 꼴을 막는다
    }
    if (!inner?.roots.some((r) => within(d, r))) globs.push(`${d}/*/**/${anyCase('.git')}`, `${d}/*/**/${anyCase('.git')}/**`)
  }
  // 이 대화의 저장소는 그대로 읽는다. 읽기만 하는 자리 안의 것도 읽지 못하게 한다
  const own = Object.values(ownGitDirs(cwd)).filter((d) => typeof d === 'string') // 꾸민 .git 파일이 가리키는 다른 저장소도, 제 git 폴더라고 꾸민 폴더 안의 .git도 빼 주지 않는다
  for (const p of inner?.deny ?? []) if (accessAt(map, p) !== 'deny' && !within(cwd, path.dirname(p)) && !own.some((g) => within(g, p))) map[p] = 'deny'
  for (const p of inner?.read ?? []) if (accessAt(map, p) === 'write') map[p] = 'read'
  for (const d of inner?.missing ?? []) if (accessAt(map, d) === 'write') globs.push(path.join(d, anyCase('.git')), `${path.join(d, anyCase('.git'))}/**`)
  if (!o.readOnly) globs.push(...keep(map, cwd, o.kept ?? []))
  // 폴더 이름에 무늬 글자가 있으면 Codex가 다르게 읽는다. 무늬로 적은 줄과 가르려고 정말 있는 자리인지 본다
  const all = [...plan.filesystem.denyRead, ...plan.filesystem.denyWrite, ...plan.filesystem.allowWrite, ...wall.opened, ...wall.dirs]
  if ([cwd, ...gits, ...writes, ...(o.codexHome ? [realAt(o.codexHome)] : []), ...all.filter((p) => fs.lstatSync(p, { throwIfNoEntry: false }))].some(isGlob)) return undefined
  for (const g of globs) map[g] = 'deny'
  // 이 컴퓨터의 주소는 어느 쪽이든 닫는다. 앱 개발의 루프백만 연다 (시험 · 화면 그림)
  const loop = ['localhost', '127.0.0.1'], allow = o.sites === '*' ? (o.app ? [] : ['*']) : o.sites
  const rule = (l: string[], v: 'allow' | 'deny') => Object.fromEntries(l.map((h) => [h, v]))
  const network: CodexProfile['network'] = !o.app && !allow.length ? { enabled: false }
    : { enabled: true, allow_local_binding: o.app, domains: { ...rule(allow, 'allow'), ...rule(plan.network.deniedDomains, 'deny'), ...(o.app && rule(loop, 'allow')) } }
  return { filesystem: map, network }
}

/** 안쪽 `.git`을 무늬로 막아 폴더의 이름 바꾸기 · 지우기가 모두 막히는가 */
export const pinned = (p: CodexProfile): boolean => Object.keys(p.filesystem).some((k) => k.includes('/*/**/'))

/** 명령 줄의 -c 값 (TOML). JSON의 글 · 수 · 참거짓은 TOML과 같고, 표만 꼴이 다르다 */
export function toml(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(toml).join(', ')}]`
  if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)} = ${toml(x)}`).join(', ')} }`
  return JSON.stringify(v)
}
