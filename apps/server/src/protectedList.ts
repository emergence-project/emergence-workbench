// 보호 목록을 읽는다 (12/4 D3): 앱 고치기 대화의 판정(agentPolicy.ts judgeApp)과 설정 › 에이전트 › 받는 지침이 쓴다.
// 대화의 작업 폴더가 아니라 도는 앱의 폴더(앱 저장소)에서 읽는다: 에이전트가 작업 폴더의 목록을 고쳐 제 보호를 풀지 못하게.
// 고위험(highRisk.ts 「판정에서 나눈 파일」): 이 파일이 빈 목록을 내면 보호가 풀린다.
import fs from 'node:fs'
import path from 'node:path'
import { isProtected, PROTECTED_LIST_FILE, protectedPaths } from '@rw/core'
import { appFile } from './agentPaths.js'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import { t } from './i18n.js'

/** 판정 맥락의 보호 목록 (PolicyCtx가 잇는다): 없으면 보지 않는다(다른 앱 · 시험), null이면 읽지 못해 모든 고치기를 묻는다 */
export interface ProtectedCtx { protectedPaths?: () => readonly string[] | null }

let cache: { file: string; mtime: number; paths: string[] | null } | undefined

/** 보호 경로 목록. 파일이 없거나 꼴이 틀리면 null (판정은 그때 모든 고치기를 묻는다) */
export function readProtectedList(root = appFile('')): string[] | null {
  const file = path.join(root, PROTECTED_LIST_FILE)
  let mtime: number
  try { mtime = fs.statSync(file).mtimeMs } catch { return null }
  if (cache?.file === file && cache.mtime === mtime) return cache.paths
  let paths: string[] | null
  try { paths = protectedPaths(fs.readFileSync(file, 'utf8')) } catch (e) { console.warn(`보호 목록을 읽지 못했습니다: ${(e as Error).message}`); paths = null }
  cache = { file, mtime, paths }
  return paths
}

/**
 * 보호 경로 고치기 (12/4 D3, 소개 › 개발 원칙 「허락 없이 고치지 않는 것」): 어느 맡기는 정도든 사용자만 답하는 카드로 한 번씩 묻는다(「늘」 없음, critical.ts PROTECTED_WHY).
 * 고치기 도구만 본다: 명령으로 고친 것은 CI protected가 PR의 `허락:` 줄로 잡는다 (Claude Code 묻기 규칙과 같은 범위)
 */
/**
 * 링크를 따라간 실제 자리의 저장소 기준 경로 (12/4 D3 독립 검토: 작업 폴더 안의 링크 gh → .github). 아직 없는 파일은 있는 가장 가까운 부모를 따라간다.
 * 저장소 밖으로 나가거나 읽지 못하면 받은 경로 그대로
 */
function realRel(repo: string, rel: string): string {
  try {
    const root = fs.realpathSync(repo)
    let at = path.join(repo, rel)
    const rest: string[] = []
    while (!fs.existsSync(at) && at !== repo) { rest.unshift(path.basename(at)); at = path.dirname(at) }
    const real = path.join(fs.realpathSync(at), ...rest)
    const r = path.relative(root, real)
    return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep).join('/') : rel
  } catch { return rel }
}

/** 보호 경로 카드의 열쇠 머리 */
const PROTECTED_KEY = 'protected:'
/**
 * 사용자가 보호 경로 카드에서 허락한 고치기가 끝난 뒤 에이전트에게 건네는 말 (12/5): 카드는 사용자에게만 보여, 대화가 허락을 받은 줄 모르고
 * 「막는 장치가 없었다」고 보고했다. 보호 경로 카드가 아니면 없다. 목록을 읽지 못해 물은 고치기는 보호 경로라고 하지 않는다
 */
export function protectedNote(ctx: ProtectedCtx, key: string): { note?: string } {
  if (!key.startsWith(PROTECTED_KEY)) return {}
  const file = key.slice(PROTECTED_KEY.length)
  if (!ctx.protectedPaths?.()) return { note: `The app could not read the list of protected paths, so it asked the user before this edit of ${file}, and the user allowed it on the permission card. The permission covers this one edit.` }
  return { note: `The app asked the user before this edit, because ${file} is a protected path, and the user allowed it on the permission card. The permission covers this one edit of this one file. In the pull request description, add a line that starts with \`허락:\` and says, with today's date, that the user allowed the change to ${file} on the card. A sub-agent puts this in its report instead.` }
}

export function protectedAsk(ctx: PolicyCtx, rel: string): Verdict | undefined {
  if (!ctx.protectedPaths) return undefined
  const paths = ctx.protectedPaths()
  if (paths && !isProtected(rel, paths) && !isProtected(realRel(ctx.repo, rel), paths)) return undefined
  const summary = paths ? t(`보호 경로 고치기: ${rel}`, `Change a protected path: ${rel}`) : t(`보호 목록을 읽지 못해 묻는 고치기: ${rel}`, `Change a file (the protected list could not be read): ${rel}`)
  return { kind: 'ask', summary, key: `${PROTECTED_KEY}${rel}`, label: t(`보호 경로 · ${rel}`, `Protected path · ${rel}`), claim: rel, does: 'edit', once: true, critical: 'delete' }
}
