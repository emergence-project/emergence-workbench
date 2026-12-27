// 보호 목록을 읽는다 (12/4 D3): 앱 고치기 대화의 판정(agentPolicy.ts judgeApp)과 설정 › 에이전트 › 받는 지침이 쓴다.
// 대화의 작업 폴더가 아니라 도는 앱의 폴더(앱 저장소)에서 읽는다: 에이전트가 작업 폴더의 목록을 고쳐 제 보호를 풀지 못하게.
// 고위험(highRisk.ts 「판정에서 나눈 파일」): 이 파일이 빈 목록을 내면 보호가 풀린다.
import fs from 'node:fs'
import path from 'node:path'
import { isProtected, PROTECTED_LIST_FILE, protectedPaths } from '@rw/core'
import { appFile } from './agentPaths.js'
import type { WritePlace } from './agentPlaces.js'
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

/** 보호 경로 카드의 열쇠 머리 */
const PROTECTED_KEY = 'protected:'
/**
 * 사용자가 보호 경로 카드에서 허락한 고치기가 끝난 뒤 에이전트에게 건네는 말 (12/5): 카드는 사용자에게만 보여, 대화가 허락을 받은 줄 모르고
 * 「막는 장치가 없었다」고 보고했다. 보호 경로 카드가 아니면 없다. 목록을 읽지 못해 물은 고치기는 보호 경로라고 하지 않는다
 */
export function protectedNote(ctx: ProtectedCtx, key: string, kept = false): { note?: string } {
  if (!key.startsWith(PROTECTED_KEY)) return {}
  const file = key.slice(PROTECTED_KEY.length)
  const covers = kept ? 'The permission covers further edits of this one file in this conversation until its pull request is merged, so the app does not ask again for this file. Another protected file asks separately.' : 'The permission covers this one edit of this one file.'
  if (!ctx.protectedPaths?.()) return { note: `The app could not read the list of protected paths, so it asked the user before this edit of ${file}, and the user allowed it on the permission card. The permission covers this one edit.` }
  return { note: `The app asked the user before this edit, because ${file} is a protected path, and the user allowed it on the permission card. ${covers} In the pull request description, add a line that starts with \`허락:\` and says, with today's date, that the user allowed the change to ${file} on the card. A sub-agent puts this in its report instead.` }
}

/**
 * 「PR을 합칠 때까지」 준 보호 경로 허락을 끝낸다 (12/27): PR이 합쳐졌을 때와, 일(PR)을 다른 대화에 넘길 때(agentHandOver.ts pass).
 * 넘긴 뒤에는 앞 대화가 합침을 모르므로, 남겨 두면 일을 돌려받은 뒤 다음 PR까지 이어진다
 */
export function endProtected(c: { alwaysKeys?: { key: string; label: string }[] }): void {
  if (c.alwaysKeys) c.alwaysKeys = c.alwaysKeys.filter((a) => !a.key.startsWith(PROTECTED_KEY))
}

/** 이 대화의 PR이 합쳐졌다고 적는다. 합침(merged)은 이 함수로만 적는다: 따로 적으면 보호 경로 허락이 다음 PR까지 남는다 (protectedList.test.ts가 본다) */
export function prLanded(c: { merged?: string; alwaysKeys?: { key: string; label: string }[] }, sha: string): void {
  c.merged = sha || 'merged'
  endProtected(c)
}

/**
 * 보호 경로 고치기 (12/4 D3, 소개 › 개발 원칙 「허락 없이 고치지 않는 것」): 어느 맡기는 정도든 사용자만 답하는 카드로 묻는다(critical.ts PROTECTED_WHY).
 * 사용자는 한 번만 허락하거나, 이 대화의 PR을 합칠 때까지 그 파일을 허락한다(untilMerge, 12/27 사용자 결정). 목록을 읽지 못해 물은 카드는 한 번뿐이다
 * 고치기 도구만 본다: 명령으로 고친 것은 CI protected가 PR의 `허락:` 줄로 잡는다 (Claude Code 묻기 규칙과 같은 범위)
 * rel = 카드에 보일 실제 파일, all = 적힌 글자와 링크를 따라간 자리 모두 (agentPlaces.ts writePlace): 하나라도 보호 경로면 묻는다
 */
export function protectedAsk(ctx: PolicyCtx, { file: rel, all }: WritePlace): Verdict | undefined {
  if (!ctx.protectedPaths) return undefined
  const paths = ctx.protectedPaths()
  if (paths && !all.some((r) => isProtected(r, paths))) return undefined
  const summary = paths ? t(`보호 경로 고치기: ${rel}`, `Change a protected path: ${rel}`) : t(`보호 목록을 읽지 못해 묻는 고치기: ${rel}`, `Change a file (the protected list could not be read): ${rel}`)
  return { kind: 'ask', summary, key: `${PROTECTED_KEY}${rel}`, label: t(`보호 경로 · ${rel}`, `Protected path · ${rel}`), claim: rel, does: 'edit', once: true, ...(paths && { untilMerge: true as const }), critical: 'delete' }
}
