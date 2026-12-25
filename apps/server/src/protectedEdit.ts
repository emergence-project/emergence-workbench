/**
 * 보호 목록을 설정에서 고치기 (12/5 할 일 33): 저장하면 앱이 새 작업 폴더에서 목록(.agents/rules/development.md)과 묻기 규칙 · 셸 쓰기 막기(.claude/settings.json)를 고쳐 PR을 연다.
 * 도는 앱의 목록은 PR을 합치고 새 버전을 받은 뒤에 바뀐다. 앱은 합치지 않는다: 합치기는 사용자가 GitHub에서 한다
 * (12/5 독립 검토: 화면의 합치기는 이 컴퓨터의 스크립트가 흉내 낼 수 있다). 한 번에 PR 하나이고, 앱을 다시 시작해도 이어 보게 설정 폴더에 적어 둔다
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { askRulesFor, denyWritePaths, editProtected, PROTECTED_LIST_FILE, protectedGroups, protectedPaths, type ProtectedGroup } from '@rw/core'
import type { ProtectedEdit } from '@rw/core/contract/about'
import { z } from 'zod'
import { appFile } from './agentPaths.js'
import { appBranch, type AppWork } from './appWorktree.js'
import { git } from './git.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const Saved = z.object({
  id: z.string(), dir: z.string(), branch: z.string(), state: z.enum(['opening', 'waiting', 'failed']),
  added: z.array(z.string()), removed: z.array(z.string()), url: z.string().optional(), error: z.string().optional(),
  relabeled: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
  /** 올리기 시작함: 그 전에 실패했으면 열린 PR이 있을 수 없어 GitHub에 묻지 않는다 */
  pushing: z.boolean().optional(),
})
type Saved = z.infer<typeof Saved>

const badSettings = (key: string): Error => new Error(t(`.claude/settings.json의 ${key} 값을 읽지 못해 올리지 않았습니다`, `Nothing was pushed: ${key} in .claude/settings.json could not be read`))
/** 없으면 빈 것으로 본다. 있는데 꼴이 다르면 던진다: 읽지 못한 설정을 덮어쓰면 잠금이 조용히 풀린다 */
const obj = (v: unknown, key: string): Record<string, unknown> => { if (v === undefined) return {}; if (!v || typeof v !== 'object' || Array.isArray(v)) throw badSettings(key); return { ...v } }
const texts = (v: unknown, key: string): string[] => { if (v === undefined) return []; if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw badSettings(key); return v }

/**
 * 작업 폴더의 .claude/settings.json을 고친 목록에 맞춘다: 묻기 규칙(permissions.ask)과 셸 쓰기 막기(sandbox.filesystem.denyWrite).
 * 한쪽만 맞추면 셸로만 고칠 수 있는 잠긴 글이 생긴다. 다른 키와 목록에서 만들지 않은 줄은 그대로 두고, 샌드박스를 쓰지 않는 설정에는 만들지 않는다. was = 고치기 전 목록
 */
const regenerate = async (dir: string, was: readonly string[]): Promise<void> => {
  const file = path.join(dir, '.claude/settings.json')
  const settings: Record<string, unknown> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const now = protectedPaths(fs.readFileSync(path.join(dir, PROTECTED_LIST_FILE), 'utf8'))
  const permissions = obj(settings.permissions, 'permissions')
  settings.permissions = { ...permissions, ask: askRulesFor(now, was, texts(permissions.ask, 'permissions.ask')) }
  if (settings.sandbox !== undefined) {
    const sandbox = obj(settings.sandbox, 'sandbox'), filesystem = obj(sandbox.filesystem, 'sandbox.filesystem')
    settings.sandbox = { ...sandbox, filesystem: { ...filesystem, denyWrite: denyWritePaths(now, was, texts(filesystem.denyWrite, 'sandbox.filesystem.denyWrite')) } }
  }
  fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`)
}

/** 도는 앱의 목록을 묶음으로. 줄을 나눠 읽지 못하면 null */
export function runningGroups(root = appFile('')): ProtectedGroup[] | null {
  try { return protectedGroups(fs.readFileSync(path.join(root, PROTECTED_LIST_FILE), 'utf8')) } catch { return null }
}

/** PR 설명: 허락 줄에는 앱이 아는 것(설정 화면의 저장 요청)만 적는다. 승인은 사용자의 합치기다 */
export function editBody(added: string[], removed: string[], today: string, relabeled: { from: string; to: string }[] = []): string {
  const what = [...added.map((p) => `+ \`${p}\``), ...removed.map((p) => `- \`${p}\``), ...relabeled.map((r) => `설명 「${r.from}」 → 「${r.to}」`)].join(', ')
  return [
    '앱 문서 › 에이전트 지침 › 잠긴 글 목록의 저장 요청으로 앱이 연 PR입니다.', '',
    ...added.map((p) => `- 더함: \`${p}\``), ...removed.map((p) => `- 뺌: \`${p}\``), ...relabeled.map((r) => `- 묶음 설명: 「${r.from}」 → 「${r.to}」`), '',
    `허락: ${today} 설정 화면의 저장 요청으로 앱이 엶 (${what}). 사용자가 합치면 승인한 것`,
    '위험: 잠긴 글 목록',
    '미확인: 독립 검토를 받지 않음',
  ].join('\n')
}

/** 이 PR이 고쳐도 되는 파일: 목록의 정본과 거기서 만든 파일. 다른 것이 끼면 올리지 않는다 (submit은 바뀐 것을 모두 올린다) */
const mine = (f: string): boolean => [PROTECTED_LIST_FILE, '.claude/settings.json'].includes(f)
const changedFiles = async (dir: string): Promise<string[]> => (await git(dir, ['status', '--porcelain', '--no-renames', '-uall', '-z'])).split('\0').filter(Boolean).map((l) => l.slice(3))

/**
 * Finder · 탐색기로 고른 폴더를 목록에 적는 꼴로 (12/8): 앱 저장소 안이면 저장소 기준, 홈 폴더 안이면 ~/, 폴더는 / 로 끝난다.
 * 둘 다 밖이거나 저장소 폴더 자체 · 홈 폴더 자체면 null (목록에 적을 수 없다)
 */
export function listPathOf(picked: string, root: string, home: string): string | null {
  const rel = (base: string) => { const r = path.relative(base, picked); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep).join('/') : null }
  const inRepo = rel(root)
  if (inRepo !== null) return `${inRepo}/`
  if (path.resolve(picked) === path.resolve(root)) return null
  const inHome = rel(home)
  return inHome !== null ? `~/${inHome}/` : null
}

/** 저장소에 그 글자 그대로 있는 경로인가 (맥의 파일 시스템은 Goals/도 goals/로 연다) */
export function existsExactly(root: string, rel: string): boolean {
  let at = root
  for (const part of rel.split('/').filter(Boolean)) {
    try { if (!fs.readdirSync(at).includes(part)) return false } catch { return false }
    at = path.join(at, part)
  }
  return fs.statSync(at).isDirectory() === rel.endsWith('/')
}

export interface EditDeps { root?: string; regen?: (dir: string, was: readonly string[]) => Promise<void>; changed?: (dir: string) => Promise<string[]> }

export function protectedEditor(configDir: string, work: AppWork, deps: EditDeps = {}) {
  const file = path.join(configDir, 'protected-edit.json')
  const regen = deps.regen ?? regenerate, changed = deps.changed ?? changedFiles
  let running: Promise<void> | undefined
  const read = (): Saved | undefined => {
    if (!fs.existsSync(file)) return undefined
    try { return Saved.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch {
      return { id: '', dir: '', branch: '', state: 'failed', added: [], removed: [], error: t('저장한 기록을 읽지 못했습니다', 'The saved record could not be read') }
    }
  }
  const write = (s: Saved): void => { fs.mkdirSync(configDir, { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify(s, null, 2)); fs.renameSync(`${file}.tmp`, file) }
  /** 그 기록만 지운다 (기다리는 사이 새로 저장했으면 두려고) */
  const clear = async (s: Saved): Promise<void> => {
    if (read()?.id !== s.id) return
    fs.rmSync(file, { force: true })
    if (s.dir) await work.dispose(s.dir, s.branch).catch(() => undefined)
  }
  /** 열린 PR. 적기 전에 앱이 멈췄어도 브랜치로 찾는다 */
  const openPr = async (s: Saved) => { const c = s.branch && s.pushing ? await work.checks(s.dir, s.branch) : undefined; return c?.pr === undefined ? undefined : c }

  const open = async (first: Saved, groups: string[][], before: string[], labels?: string[], beforeLabels?: string[]): Promise<void> => {
    let s = first
    try {
      const { dir, branch } = await work.prepare(s.id)
      const md = path.join(dir, PROTECTED_LIST_FILE)
      const old = fs.readFileSync(md, 'utf8')
      // 화면이 보인 목록(도는 앱)과 main의 목록이 다르면, 그새 합친 줄을 지우게 되므로 멈춘다
      if (protectedPaths(old).join('\n') !== before.join('\n') || (beforeLabels && protectedGroups(old).map((g) => g.ko).join('\n') !== beforeLabels.join('\n'))) throw new Error(t('main의 목록이 이 앱의 목록과 다릅니다. 앱을 새 버전으로 올린 뒤 다시 고치세요', 'The list on main differs from this app. Update the app, then edit again'))
      fs.writeFileSync(md, editProtected(old, groups, labels))
      await regen(dir, before)
      const other = (await changed(dir)).filter((f) => !mine(f))
      if (other.length) throw new Error(t(`목록과 관계없는 파일이 바뀌어 올리지 않았습니다: ${other.join(', ')}`, `Unrelated files changed, so nothing was pushed: ${other.join(', ')}`))
      s = { ...s, dir, branch, pushing: true }
      write(s)
      const pr = await work.submit(dir, branch, { title: '설정에서 보호 경로를 고친다 (고위험)', body: editBody(s.added, s.removed, new Date().toLocaleDateString('sv-SE'), s.relabeled) })
      write({ ...s, state: 'waiting', url: pr.url })
    } catch (e) {
      write({ ...s, state: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 2000) })
    }
  }

  return {
    async status(): Promise<ProtectedEdit> {
      const s = read()
      if (!s) return { edit: null }
      const base = { added: s.added, removed: s.removed, ...(s.relabeled?.length && { relabeled: s.relabeled }), ...(s.url && { url: s.url }) }
      if (s.state === 'opening' && running) return { edit: { ...base, state: 'opening' } }
      let pr: Awaited<ReturnType<typeof openPr>>
      try { pr = await openPr(s) } catch (e) {
        // GitHub에 묻지 못했다 (오프라인 · 로그인 풀림): 적어 둔 것을 보인다
        return { edit: { ...base, state: s.state === 'waiting' ? 'waiting' : 'failed', error: s.error ?? (e instanceof Error ? e.message : String(e)).slice(0, 500) } }
      }
      if (pr) return { edit: { ...base, state: 'waiting', ...(pr.pr !== undefined && { pr: pr.pr }), ci: !pr.done ? 'running' : pr.ok ? 'ok' : 'failed' } }
      // 열린 PR이 없다: GitHub에서 합쳤거나 닫았다
      if (s.state === 'waiting') { await clear(s); return { edit: null } }
      return { edit: { ...base, state: 'failed', error: s.error ?? t('앱이 다시 시작해 멈췄습니다', 'Stopped because the app restarted') } }
    },
    save(groups: string[][], labels?: string[]): ProtectedEdit {
      if (read()) throw new WorkbenchError(409, t('먼저 저장한 변경이 아직 끝나지 않았습니다', 'An earlier change is not finished yet'))
      const root = deps.root ?? appFile('')
      const text = fs.readFileSync(path.join(root, PROTECTED_LIST_FILE), 'utf8')
      const before = protectedPaths(text)
      let beforeLabels: string[]
      try { beforeLabels = protectedGroups(text).map((g) => g.ko); editProtected(text, groups, labels) } catch (e) { throw new WorkbenchError(400, e instanceof Error ? e.message : String(e)) }
      const after = groups.flat()
      const added = after.filter((p) => !before.includes(p)), removed = before.filter((p) => !after.includes(p))
      const relabeled = (labels ?? []).flatMap((to, i) => (to !== beforeLabels[i] ? [{ from: beforeLabels[i]!, to }] : []))
      if (!added.length && !removed.length && !relabeled.length) throw new WorkbenchError(400, t('바뀐 경로나 설명이 없습니다', 'No path or description changed'))
      const none = added.filter((p) => !p.startsWith('~') && !existsExactly(root, p))
      if (none.length) throw new WorkbenchError(400, t(`앱 저장소에 없는 경로입니다 (대소문자까지 같아야 합니다): ${none.join(', ')}`, `Not in the app repository (the case must match): ${none.join(', ')}`))
      const id = `protected-${crypto.randomBytes(4).toString('hex')}`
      const s: Saved = { id, dir: path.join(configDir, 'agent-worktrees', id), branch: appBranch(id), state: 'opening', added, removed, ...(relabeled.length && { relabeled }) }
      write(s)
      running = open(s, groups, before, relabeled.length ? labels : undefined, beforeLabels).catch((e: unknown) => console.warn('보호 경로 기록을 쓰지 못했습니다:', e)).finally(() => { running = undefined })
      return { edit: { state: 'opening', added, removed, ...(relabeled.length && { relabeled }) } }
    },
    /** 실패한 저장을 치운다. PR이 열려 있으면 치우지 않는다 (앱이 모르는 PR이 공개 저장소에 남지 않게) */
    async dismiss(): Promise<ProtectedEdit> {
      const s = read()
      if (running || (s && await openPr(s))) throw new WorkbenchError(409, t('PR이 열려 있거나 여는 중입니다. GitHub에서 닫으세요', 'The PR is open or opening. Close it on GitHub'))
      if (s) await clear(s)
      return { edit: null }
    },
    /** 시험: 여는 일이 끝날 때까지 */
    idle: () => running ?? Promise.resolve(),
  }
}
