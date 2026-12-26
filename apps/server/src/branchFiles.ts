/**
 * 앱 고치기 대화의 브랜치가 main과 다르게 고친 파일 (12/26 피드백): 겹침 줄 · 새 대화 열기 전 겹침 · 파일 잠금이 견주는 값.
 * 그 전에는 대화 내내 더하기만 하는 changed로 견주어, PR을 차례로 올리는 대화가 이미 합친 PR의 파일까지 바꾸는 것으로 보였다.
 * changed는 「이 대화가 고친 파일」 기록으로 그대로 둔다 (화면의 변경사항).
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Stored } from './agentChatsStored.js'
import { isClone } from './appClone.js'
import { git } from './git.js'

/** main 받기를 기다리는 한도: app_submit의 답이 이만큼 늦을 수 있다 */
const FETCH_MS = 20_000

export type BranchFiles = Pick<Stored, 'changed' | 'branchFiles' | 'worktree'>

/** 아직 합치지 않은 고친 파일. 브랜치를 읽은 적이 없으면(옛 대화 · git이 아닌 폴더) 대화가 고친 파일 전부 */
export const branchFilesOf = (c: Pick<BranchFiles,'changed' | 'branchFiles'>): string[] => c.branchFiles ?? c.changed

const nul = (s: string) => s.split('\0').filter(Boolean)

/**
 * 작업 폴더에서 갈래 이후 바뀐 파일 (올린 것 · 올리지 않은 것 · 새 파일). origin/main과 내용이 같은 파일은 뺀다:
 * squash로 합친 뒤 main을 아직 병합하지 않은 브랜치에서도 합친 파일이 빠진다
 * (합친 뒤 main에서 또 바뀐 파일은 병합할 때까지 남는다: 부딪힐 수 있다). 읽지 못하면 undefined
 */
export async function readBranchFiles(dir: string): Promise<string[] | undefined> {
  if (!fs.existsSync(path.join(dir, '.git'))) return undefined
  try {
    const base = (await git(dir, ['merge-base', 'HEAD', 'origin/main'])).trim()
    if (!base) return undefined
    const names = async (ref: string) => nul(await git(dir, ['diff', '--name-only', '--no-renames', '-z', ref, '--']))
    const [since, unlike, fresh] = await Promise.all([names(base), names('origin/main'), git(dir, ['ls-files', '--others', '--exclude-standard', '-z']).then(nul)])
    const differs = new Set(unlike)
    return [...new Set([...since.filter((f) => differs.has(f)), ...fresh])]
  } catch { return undefined }
}

/**
 * 대화의 목록을 지금 브랜치로 맞춘다 (차례 끝 · PR을 올린 뒤 · 다시 맡긴 뒤 · 되돌린 뒤). 읽지 못하면 그대로 둔다. 던지지 않는다.
 * fetch = main을 먼저 받는다: 앞 PR을 합친 뒤 main을 받지 않은 작업 폴더에서는 합친 파일이 아직 다르게 보인다. 받지 못하면 있는 것으로 읽는다
 */
export async function refreshBranchFiles(c: BranchFiles, o: { fetch?: boolean } = {}): Promise<void> {
  const dir = c.worktree
  if (!dir || !fs.existsSync(path.join(dir, '.git'))) return
  const before = new Set(branchFilesOf(c))
  // 옛 git worktree(.git이 파일)는 ref를 앱 저장소와 함께 쓴다: 앱 저장소의 잠금 밖에서 바꾸지 않는다. 그쪽은 앱이 업데이트를 보며 받는다
  if (o.fetch && isClone(dir)) await git(dir, ['fetch', '--quiet', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { timeout: FETCH_MS }).catch(() => undefined)
  const files = await readBranchFiles(dir)
  // 읽는 사이에 고치기 시작한 파일은 남긴다
  if (files) c.branchFiles = [...new Set([...files, ...branchFilesOf(c).filter((f) => !before.has(f))])]
}
