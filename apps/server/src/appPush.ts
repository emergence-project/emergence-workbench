// 앱 고치기를 켜도 되는지: 이 컴퓨터의 GitHub 계정이 앱 저장소(origin)에 올릴 수 있는가 (12/12 사용자 결정 「올릴 권한 있으면 켜기」).
// README대로 공개 저장소를 받아 설치한 사람은 올릴 권한이 없어 앱 고치기의 PR이 늘 실패한다. 포크로 설치하면 자기 포크에 올릴 수 있어 켜진다.
// 켤 때 GitHub에 묻고 설정 폴더 app-push.json에 기억한다. 묻지 못하면(오프라인 · gh 없음) 같은 저장소의 지난 값, 그것도 없으면 켠다(옛 동작).
// 지난 값이 「올릴 수 있음」이면 그 값으로 앱을 먼저 열고 뒤에서 묻는다 (appPushAtStart, 명세 141).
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
  try {
    const push = await io.canPush(repo)
    try { fs.writeFileSync(path.join(configDir, FILE), `${JSON.stringify({ repo, push, at: new Date().toISOString() })}\n`) } catch { /* 기억하지 못해도 이번에는 이 값으로 */ }
    return { repo, push }
  } catch {
    const push = lastPush(repo, configDir)
    return push === undefined ? { repo, push: true, guess: true } : { repo, push }
  }
}

/** 같은 저장소에서 지난번에 들은 답 (없으면 undefined) */
function lastPush(repo: string, configDir: string): boolean | undefined {
  try {
    const last = JSON.parse(fs.readFileSync(path.join(configDir, FILE), 'utf8')) as { repo?: unknown; push?: unknown }
    return last.repo === repo && typeof last.push === 'boolean' ? last.push : undefined
  } catch { return undefined }
}

/**
 * 켤 때의 권한 (명세 141 PR 3). 지난 답이 「올릴 수 있음」이면 기다리지 않고 그 값을 준다. 앱을 연 뒤 again으로 다시 물으면
 * 준 push를 그 자리에서 고치고, 바뀌었으면 true를 돌려준다. 그래서 push는 쓸 때마다 읽는다 (adminApp.ts).
 * 지난 답이 없거나 「올릴 수 없음」이면 전처럼 기다린다: 권한이 새로 생겼으면 켤 때 모두 만들어야 한다 (앱 문서의 고치기 등)
 */
export async function appPushAtStart(root: string, configDir: string, io: AppPushIO = realIO): Promise<{ push: AppPush | null; again?: () => Promise<boolean> }> {
  const url = await io.origin(root)
  const repo = url && githubSlug(url)
  if (!repo || lastPush(repo, configDir) !== true) return { push: await appPush(root, configDir, io) }
  const push: AppPush = { repo, push: true }
  return { push, again: async () => { const now = await appPush(root, configDir, io); if (now?.repo !== repo || now.push === push.push) return false; push.push = now.push; return true } }
}
