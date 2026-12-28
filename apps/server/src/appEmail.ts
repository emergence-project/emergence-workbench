/**
 * 앱 저장소의 커밋에 사용자의 이메일이 남지 않게 한다 (12/28 피드백 「PR 합치기」).
 * 저장소가 공개인데, 앱 고치기의 커밋이 이 컴퓨터의 git 이메일로 만들어지고 합칠 때 GitHub가 그것을 Co-authored-by 줄로 옮겨 적었다.
 * 앱 저장소와 작업 폴더의 커밋에는 GitHub의 noreply 주소를 쓴다 (git.ts setPublicEmail). 계정을 알기 전과 찾지 못한 때는 NO_EMAIL을 쓴다: 실제 이메일로 돌아가지 않는다
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { setPublicEmail } from './git.js'
import { noreplyEmail } from './githubAccount.js'
import { githubIdentity, type RepoIO } from './githubRepos.js'

export const NO_EMAIL = 'workbench@localhost'
const Saved = z.object({ login: z.string().min(1), id: z.number().int().positive() })

/** 앱 저장소(root)와 작업 폴더들(<설정 폴더>/agent-worktrees). git에 넘기는 경로가 링크를 푼 것일 수도 있어 둘 다 적는다 */
function rootsOf(root: string, configDir: string): string[] {
  const all = [path.resolve(root), path.join(path.resolve(configDir), 'agent-worktrees')]
  return [...new Set(all.flatMap((p) => { try { return [p, fs.realpathSync.native(p)] } catch { return [p] } }))]
}

/** 앱에 로그인한 계정(account.json), 없으면 gh · git 로그인의 계정. 못 찾으면 null */
async function find(configDir: string, io: RepoIO): Promise<string | null> {
  try { return noreplyEmail(Saved.parse(JSON.parse(fs.readFileSync(path.join(configDir, 'account.json'), 'utf8')))) } catch { /* 앱에 로그인한 적 없음 */ }
  return (await githubIdentity(io))?.email ?? null
}

/** 켤 때 바로 막고(NO_EMAIL), 돌려준 함수를 부를 때마다 계정을 다시 찾는다. 못 찾으면 전에 찾은 것을 그대로 쓴다 */
export function keepEmailPrivate(root: string, configDir: string, io: RepoIO): () => Promise<void> {
  let email = NO_EMAIL
  const put = () => setPublicEmail({ roots: rootsOf(root, configDir), email })
  put()
  return async () => { email = await find(configDir, io) ?? email; put() }
}
