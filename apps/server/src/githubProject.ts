/**
 * GitHub 저장소에 이 앱의 프로젝트(workbench/research.yaml)가 이미 있는지, 받기 전에 묻는다 (명세 171).
 * 로그인은 저장소 목록(githubRepos.ts)과 같은 차례로 찾고, 없으면 로그인 없이 묻는다(공개 저장소). 토큰은 저장하거나 돌려주지 않는다.
 */
import YAML from 'yaml'
import type { FoundProject, GitHubProject } from '@rw/core/contract/register'
import type { GitHubRepo } from './clone.js'
import { tokenFrom, type RepoIO } from './githubRepos.js'
import { t } from './i18n.js'

const FILE = 'workbench/research.yaml'
const notFound = (e: unknown) => /\b404\b/.test(e instanceof Error ? e.message : String(e))

/** GitHub contents 답의 글에서 화면에 보일 것만 */
export function projectFrom(reply: unknown, name: string): FoundProject | null {
  const content = reply && typeof reply === 'object' ? (reply as { content?: unknown }).content : undefined
  if (typeof content !== 'string') return null
  let raw: unknown
  // 읽지 못하는 글이어도 프로젝트는 있는 것이다: 이름만 보이고 덮어쓰지 않는다
  try { raw = YAML.parse(Buffer.from(content, 'base64').toString('utf8')) } catch { raw = undefined }
  const at = (k: string): string => { const v: unknown = raw && typeof raw === 'object' ? Reflect.get(raw, k) : undefined; return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '' }
  return { title: at('title') || name, question: at('question'), ...(at('summary') && { summary: at('summary').replace(/\s+/g, ' ') }) }
}

/** 예제 모드에서 이미 프로젝트가 있는 저장소 */
const SAMPLE: Record<string, () => FoundProject> = {
  'example-user/thesis': () => ({ title: t('학위 논문', 'Thesis'), question: t('학위 논문의 원고와 계산을 모읍니다.', 'The manuscript and calculations of the thesis.'), summary: t('학위 논문 원고와 계산', 'Thesis manuscript and calculations'), kind: 'research', fields: [] }),
}

export async function askGitHubProject(io: RepoIO, repo: GitHubRepo, appToken: string | null, sample = false): Promise<GitHubProject> {
  if (sample) return { asked: true, project: SAMPLE[`${repo.owner}/${repo.name}`]?.() ?? null }
  const base = `repos/${repo.owner}/${repo.name}`
  const api = (token: string) => (p: string) => io.getJson(`https://api.github.com/${p}`, token)
  const ways: (() => Promise<((p: string) => Promise<unknown>) | null>)[] = [
    async () => (appToken ? api(appToken) : null),
    async () => async (p) => JSON.parse(await io.run('gh', ['api', p])) as unknown,
    async () => { const token = tokenFrom(await io.run('git', ['credential', 'fill'], 'protocol=https\nhost=github.com\n\n')); return token ? api(token) : null },
    async () => api(''),
  ]
  for (const way of ways) {
    try {
      const get = await way()
      if (!get) continue
      try { return { asked: true, project: projectFrom(await get(`${base}/contents/${FILE}`), repo.name) } } catch (e) {
        // 404는 파일이 없거나 저장소를 볼 수 없다는 뜻이라, 저장소가 보이는지 한 번 더 묻는다
        if (notFound(e)) { await get(base); return { asked: true, project: null } }
      }
    } catch { /* 다음 방법 */ }
  }
  return { asked: false }
}
