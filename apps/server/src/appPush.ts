// 앱 고치기를 켜도 되는지: 이 컴퓨터의 GitHub 계정이 앱 저장소(origin)에 올릴 수 있는가 (12/12 사용자 결정 「올릴 권한 있으면 켜기」).
// README대로 공개 저장소를 받아 설치한 사람은 올릴 권한이 없어 앱 고치기의 PR이 늘 실패한다. 포크로 설치하면 자기 포크에 올릴 수 있어 켜진다.
// 켤 때 한 번 GitHub에 묻고 설정 폴더 app-push.json에 기억한다. 묻지 못하면(오프라인 · gh 없음) 같은 저장소의 지난 값, 그것도 없으면 켠다(옛 동작).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

/** repo = owner/name, push = 올릴 수 있는가. GitHub 저장소가 아니면 null (묻지 않고 켠다) */
export interface AppPush {
  repo: string
  push: boolean
  /** 묻지 못했고 지난 값도 없어 켜기만 한 것 (확인한 권한이 아니다) */
  guess?: true
}

/** origin 주소에서 owner/name (github.com만) */
export function githubSlug(url: string): string | null {
  const m = url.trim().match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/)
  return m ? `${m[1]}/${m[2]}` : null
}

export interface AppPushIO {
  origin(root: string): Promise<string | null>
  /** GitHub의 permissions.push. 묻지 못하면 throw */
  canPush(repo: string): Promise<boolean>
}

const realIO: AppPushIO = {
  async origin(root) {
    try { return (await exec('git', ['-C', root, 'remote', 'get-url', 'origin'], { timeout: 5_000, windowsHide: true })).stdout.trim() || null } catch { return null }
  },
  async canPush(repo) {
    const r = await exec('gh', ['api', `repos/${repo}`, '--jq', '.permissions.push'], { timeout: 8_000, windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })
    const v = r.stdout.trim()
    if (v !== 'true' && v !== 'false') throw new Error(`permissions.push: ${v || '(없음)'}`)
    return v === 'true'
  },
}

const FILE = 'app-push.json'

export async function appPush(root: string, configDir: string, io: AppPushIO = realIO): Promise<AppPush | null> {
  const url = await io.origin(root)
  const repo = url && githubSlug(url)
  if (!repo) return null
  const file = path.join(configDir, FILE)
  try {
    const push = await io.canPush(repo)
    try { fs.writeFileSync(file, `${JSON.stringify({ repo, push, at: new Date().toISOString() })}\n`) } catch { /* 기억하지 못해도 이번에는 이 값으로 */ }
    return { repo, push }
  } catch {
    try {
      const last = JSON.parse(fs.readFileSync(file, 'utf8')) as { repo?: unknown; push?: unknown }
      if (last.repo === repo && typeof last.push === 'boolean') return { repo, push: last.push }
    } catch { /* 지난 값 없음 */ }
    return { repo, push: true, guess: true }
  }
}
