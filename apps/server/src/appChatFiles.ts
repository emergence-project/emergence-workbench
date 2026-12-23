// 앱 고치기 대화의 파일 경로 열기 (12/23): 대화 글 · 첨부 · @의 경로를 프로젝트 파일과 같은 주소(/api/researches/<rid>/file)로 연다.
// rid는 `_app:<대화>`다. 그 대화의 작업 폴더에서 먼저 찾고, 없으면(합친 뒤 폴더를 치웠으면) 앱 저장소의 지금 파일에서 찾는다.
// 다른 앱을 고치는 대화(`_app:<대화>:own`)는 앱 저장소가 제 것이 아니라 작업 폴더에서만 찾는다.
// 여는 것은 git이 빼지 않는 파일(추적하는 것과 새 파일)뿐이다: .gitignore가 뺀 것과 비밀이 든 곳은 「없음」으로 답한다.
import fs from 'node:fs'
import path from 'node:path'
import { touchesSecret } from '@rw/core'
import { isInside } from './fsutil.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { findRepoFile, listRepoTree, repoFileKind, repoRelative, type RepoFileFound, type RepoTree } from './repoFiles.js'
import { WorkbenchError } from './workbench.js'

const RID = /^_app:([\w-]{1,80})(:own)?$/
export const isAppChatFiles = (rid: string): boolean => rid.startsWith('_app:')

/** 찾을 폴더들 (있는 것만, 차례대로) */
export function appChatRoots(rid: string, base: string, appRoot: string | undefined): string[] {
  const m = RID.exec(rid)
  if (!m) throw new WorkbenchError(400, t('대화 폴더 이름이 올바르지 않습니다', 'Invalid conversation folder name'))
  const roots = [path.join(base, m[1]!), ...(m[2] || !appRoot ? [] : [appRoot])]
  return roots.filter((r) => fs.existsSync(r))
}

/** 절대 경로는 그 폴더 안의 것이면 상대 경로로 (경로 복사로 붙여넣은 것). 다른 폴더의 절대 경로면 undefined */
function inRoots(roots: readonly string[], asked: string): string | undefined {
  if (!path.isAbsolute(asked)) return asked
  const root = roots.find((r) => isInside(r, asked) && path.resolve(asked) !== path.resolve(r))
  return root && path.relative(root, asked)
}

/** git이 빼지 않은 실제 파일이고, 링크를 따라가도 그 폴더 안인가 */
async function shown(root: string, rel: string): Promise<boolean> {
  try { if (!isInside(fs.realpathSync(root), fs.realpathSync(path.join(root, rel)))) return false } catch { return false }
  const out = await git(root, ['--literal-pathspecs', 'ls-files', '-co', '--exclude-standard', '-z', '--', rel], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  return out.split('\0').includes(rel)
}

/** 적힌 경로의 파일과 그것이 있는 폴더. 열 수 없는 것은 모두 missing (까닭을 가르지 않는다) */
export async function findAppChatFile(roots: readonly string[], asked: string): Promise<{ root?: string; found: RepoFileFound }> {
  const rel = inRoots(roots, asked)
  const missing: RepoFileFound = { asked, path: asked, status: 'missing', kind: repoFileKind(asked) }
  if (!roots[0] || rel === undefined || touchesSecret(rel)) return { found: missing }
  repoRelative(roots[0], rel)
  for (const root of roots) {
    const found = await findRepoFile(root, rel)
    if (found.status === 'missing' || touchesSecret(found.path)) continue
    if (found.status === 'deleted' || await shown(root, found.path)) return { root, found }
  }
  return { found: missing }
}

/** @로 붙일 파일 목록: 맨 앞 폴더의 것 */
export async function appChatTree(roots: readonly string[]): Promise<RepoTree> {
  for (const root of roots) {
    const tree = await listRepoTree(root)
    // 폴더 훑기는 .gitignore를 모른다: git 목록만 쓴다
    if (tree.source === 'git') return { ...tree, files: tree.files.filter((f) => !touchesSecret(f.path)), changed: tree.changed.filter((p) => !touchesSecret(p)) }
  }
  return { files: [], changed: [], source: 'git', truncated: false }
}
