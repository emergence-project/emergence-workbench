/**
 * 보호 목록을 설정에서 고치기 (12/5 할 일 33): 저장하면 앱이 새 작업 폴더에서 소개 절을 고치고, 파생 파일(AGENTS.md · 묻기 규칙)을 다시 만들어 PR을 연다.
 * 도는 앱의 목록은 PR을 합치고 새 버전을 받은 뒤에 바뀐다. 합치기는 appWorktree.ts merge의 관문을 그대로 지난다:
 * 화면이 보인 끝 커밋을 사용자가 눌렀을 때만 riskOk로 넘긴다. 한 번에 PR 하나이고, 앱을 다시 시작해도 이어 보게 설정 폴더에 적어 둔다
 */
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { editProtected, PROTECTED_LIST_FILE, protectedGroups, protectedPaths, type ProtectedGroup } from '@rw/core'
import type { ProtectedEdit } from '@rw/core/contract/about'
import { z } from 'zod'
import { appFile } from './agentPaths.js'
import type { AppWork } from './appWorktree.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const Saved = z.object({
  id: z.string(), dir: z.string(), branch: z.string(), state: z.enum(['opening', 'waiting', 'failed']),
  added: z.array(z.string()), removed: z.array(z.string()), url: z.string().optional(), error: z.string().optional(),
})
type Saved = z.infer<typeof Saved>

/** 앱의 지침 생성기를 작업 폴더에서 돌린다 (pnpm agent:guide) */
const regenerate = async (dir: string): Promise<void> => { await promisify(execFile)('node', ['scripts/agent-guide.mjs'], { cwd: dir, timeout: 2 * 60_000 }) }

/** 도는 앱의 목록을 묶음으로. 줄을 나눠 읽지 못하면 null */
export function runningGroups(root = appFile('')): ProtectedGroup[] | null {
  try { return protectedGroups(fs.readFileSync(path.join(root, PROTECTED_LIST_FILE), 'utf8')) } catch { return null }
}

/** PR 설명: 허락 줄에는 사용자가 한 일(설정에서 저장)을 그대로 적는다. 하지 않은 말을 지어내지 않는다 */
export function editBody(added: string[], removed: string[], today: string): string {
  const what = [...added.map((p) => `+ ${p}`), ...removed.map((p) => `- ${p}`)].join(', ')
  return [
    '사용자가 설정 › 에이전트 › 지침 · 스킬 · 훅에서 보호 경로를 고쳤습니다. 앱이 연 PR입니다.', '',
    ...added.map((p) => `- 더함: \`${p}\``), ...removed.map((p) => `- 뺌: \`${p}\``), '',
    `허락: ${today} 설정 화면에서 사용자가 저장함 (${what})`,
    'High-risk area: 보호 목록',
    'Not done: 독립 검토를 받지 않음',
  ].join('\n')
}

export interface EditDeps { root?: string; regen?: (dir: string) => Promise<void> }

export function protectedEditor(configDir: string, work: AppWork, deps: EditDeps = {}) {
  const file = path.join(configDir, 'protected-edit.json')
  const regen = deps.regen ?? regenerate
  let running: Promise<void> | undefined
  const read = (): Saved | undefined => {
    if (!fs.existsSync(file)) return undefined
    const r = Saved.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')))
    return r.success ? r.data : undefined
  }
  const write = (s: Saved): void => { fs.mkdirSync(configDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(s, null, 2)) }
  const clear = async (s: Saved): Promise<void> => { fs.rmSync(file, { force: true }); await work.dispose(s.dir, s.branch).catch(() => undefined) }

  const open = async (s: Saved, groups: string[][], before: string[]): Promise<void> => {
    try {
      const made = await work.prepare(s.id)
      const next = { ...s, ...made }
      write(next)
      const md = path.join(made.dir, PROTECTED_LIST_FILE)
      const old = fs.readFileSync(md, 'utf8')
      // 화면이 보인 목록(도는 앱)과 main의 목록이 다르면, 그새 합친 줄을 지우게 되므로 멈춘다
      if (protectedPaths(old).join('\n') !== before.join('\n')) throw new Error(t('main의 목록이 이 앱의 목록과 다릅니다. 앱을 새 버전으로 올린 뒤 다시 고치세요', 'The list on main differs from this app. Update the app, then edit again'))
      fs.writeFileSync(md, editProtected(old, groups))
      await regen(made.dir)
      const pr = await work.submit(made.dir, made.branch, { title: '설정에서 보호 경로를 고친다 (고위험)', body: editBody(s.added, s.removed, new Date().toLocaleDateString('sv-SE')) })
      write({ ...next, state: 'waiting', url: pr.url })
    } catch (e) {
      write({ ...(read() ?? s), state: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 2000) })
    }
  }

  const status = async (): Promise<ProtectedEdit> => {
    const s = read()
    if (!s) return { edit: null }
    const base = { state: s.state, added: s.added, removed: s.removed, ...(s.url && { url: s.url }) }
    if (s.state === 'failed') return { edit: { ...base, ...(s.error && { error: s.error }) } }
    if (s.state === 'opening') return { edit: running ? base : { ...base, state: 'failed', error: t('앱이 다시 시작해 멈췄습니다', 'Stopped because the app restarted') } }
    const ci = await work.checks(s.dir, s.branch)
    // 열린 PR이 없다: GitHub에서 합쳤거나 닫았다
    if (ci.pr === undefined) { await clear(s); return { edit: null } }
    const risk = await work.risk?.(s.dir, s.branch)
    return { edit: { ...base, ...(risk?.head && { head: risk.head }), ci: !ci.done ? 'running' : ci.ok ? 'ok' : 'failed' } }
  }

  return {
    status,
    save(groups: string[][]): ProtectedEdit {
      if (read()) throw new WorkbenchError(409, t('먼저 저장한 변경이 아직 끝나지 않았습니다', 'An earlier change is not finished yet'))
      const root = deps.root ?? appFile('')
      const md = fs.readFileSync(path.join(root, PROTECTED_LIST_FILE), 'utf8')
      const before = protectedPaths(md)
      try { editProtected(md, groups) } catch (e) { throw new WorkbenchError(400, (e as Error).message) }
      const after = groups.flat()
      const added = after.filter((p) => !before.includes(p)), removed = before.filter((p) => !after.includes(p))
      if (!added.length && !removed.length) throw new WorkbenchError(400, t('바뀐 경로가 없습니다', 'No path changed'))
      const s: Saved = { id: `protected-${crypto.randomBytes(4).toString('hex')}`, dir: '', branch: '', state: 'opening', added, removed }
      write(s)
      running = open(s, groups, before).finally(() => { running = undefined })
      return { edit: { state: 'opening', added, removed } }
    },
    /** 사용자가 화면에서 본 끝 커밋(head)만 합친다. 관문(mergeGuard)이 지금 끝 커밋과 견준다 */
    async merge(head: string): Promise<ProtectedEdit> {
      const s = read()
      if (s?.state !== 'waiting') throw new WorkbenchError(409, t('합칠 PR이 없습니다', 'There is no PR to merge'))
      if (!(await work.checks(s.dir, s.branch)).ok) throw new WorkbenchError(409, t('검사가 끝나 통과한 뒤에 합칠 수 있습니다', 'It can be merged after the checks pass'))
      await work.merge(s.dir, s.branch, { riskOk: head })
      await clear(s)
      return { edit: null }
    },
    /** 실패한 저장을 치운다. 열린 PR은 GitHub에서 닫는다 */
    async dismiss(): Promise<ProtectedEdit> {
      const s = read()
      if (s && (s.state === 'waiting' || running)) throw new WorkbenchError(409, t('PR이 열려 있습니다. GitHub에서 닫으세요', 'The PR is open. Close it on GitHub'))
      if (s) await clear(s)
      return { edit: null }
    },
    /** 시험: 여는 일이 끝날 때까지 */
    idle: () => running ?? Promise.resolve(),
  }
}
