/**
 * 중앙이 앱 고치기 하위 대화를 열 때 (11/30 사용자 피드백, 중앙의 표 centralRules.ts의 「새 대화 열기」).
 * - 겹침: 고칠 파일을 바꾸는 열린 앱 고치기 대화와, 최근 3일 안에 합친 PR. PR은 앱 저장소의 로컬 git 기록으로만 본다 (네트워크 없이).
 *   열린 대화와 겹치면 중앙이 사용자에게 먼저 묻게 409로 돌려주고, 물은 뒤 overlapOk로 다시 연다 (agentCentralReview.ts checkOpen).
 *   합친 PR과만 겹치면 막지 않고 연다: 그 PR을 중앙의 답과 새 대화의 첫 지시에 알린다 (12/27 사용자 결정, mergedFor).
 * - 첫 지시: 그 파일을 구현으로 적은 소개 절의 요약 · 지킬 것(aboutGuide.ts, 훅 · pnpm agent:about과 같은 계산)과
 *   그 절 · 파일을 말하는 지금 기준의 의도 장부 항목. 이 컴퓨터에 소개 · 장부가 없으면 빼고 붙인다.
 * 고칠 파일은 중앙이 files로 건네거나 task 글에 적힌 저장소 경로에서 찾는다. 없으면 겹침도 첫 지시의 덧붙임도 없다.
 */
import path from 'node:path'
import { aboutFind, aboutText, type AboutEntry } from '@rw/core'
import { APP_RID, type CentralDecision, type CentralOpenBody } from '@rw/core/contract/agentChats'
import { readAboutEntries } from './aboutGuide.js'
import { LIVE, type Stored } from './agentChats.js'
import { branchFilesOf } from './branchFiles.js'
import { git, GIT_TIMEOUT } from './git.js'

/** 최근 합친 PR로 보는 날 수 */
export const RECENT_DAYS = 3
/** 첫 지시에 붙이는 소개 절 수 (많으면 앞의 것만) */
const ABOUT_MAX = 4
/** 알리는 합친 PR 수 (많으면 새것만) */
const MERGED_MAX = 8

/** task 글에 적힌 저장소 경로 (apps/web/src/Foo.tsx 꼴) */
const PATH_IN_TEXT = /(?:^|[\s`'"(«「])((?:apps|packages|scripts|docs|desktop|fixtures)\/[\w.@/-]+\.[A-Za-z]\w*)/g

/** 열 일의 파일: files와 task 글의 경로 (겹치지 않게, 저장소 기준) */
export function openFiles(b: Pick<CentralOpenBody, 'files' | 'task'>): string[] {
  const inText = [...b.task.matchAll(PATH_IN_TEXT)].map((m) => m[1]!)
  return [...new Set([...(b.files ?? []), ...inText].map((f) => f.trim().replace(/\\/g, '/').replace(/^\.\//, '')).filter((f) => f && !f.startsWith('/') && !f.split('/').includes('..')))]
}

/**
 * 같은 파일을 바꾸는 열린 앱 고치기 대화 (일하는 중이거나 PR이 있고 아직 합치지 않은 것, 같은 앱끼리).
 * 합치지 않고 닫은 PR은 대화에 적혀 있지 않아(네트워크로만 안다) 여기서 가리지 않는다: 그런 대화는 보관하면 빠진다
 */
export function openOverlaps(chats: Iterable<Stored>, files: string[], app?: string): { chat: Stored; files: string[] }[] {
  const want = new Set(files)
  return [...chats].flatMap((c) => {
    if (c.rid !== APP_RID || c.archived || c.merged || !(LIVE.has(c.state) || c.pr) || (c.scope.app ?? '') !== (app ?? '')) return []
    const same = [...new Set(branchFilesOf(c))].filter((f) => want.has(f))
    return same.length ? [{ chat: c, files: same }] : []
  })
}

export interface MergedPr { sha: string; subject: string; pr?: number; date: string; files: string[] }

/**
 * 최근(days일) 합친 커밋 가운데 files를 바꾼 것. origin/main을 보고, 없으면 지금 브랜치를 본다.
 * git이 없거나(묶은 앱) 실패하면 빈 목록. now = 기준 시각 (시험)
 */
export async function recentMerged(root: string, files: string[], days = RECENT_DAYS, now = Date.now()): Promise<MergedPr[]> {
  if (!files.length) return []
  const since = new Date(now - days * 86_400_000).toISOString()
  const args = (ref: string) => ['log', ref, `--since=${since}`, '--no-merges', '--name-only', '--format=%x1e%h%x1f%cI%x1f%s']
  let out = ''
  try { out = await git(root, args('origin/main'), { timeout: GIT_TIMEOUT.read }) } catch {
    try { out = await git(root, args('HEAD'), { timeout: GIT_TIMEOUT.read }) } catch { return [] }
  }
  const want = new Set(files)
  return out.split('\x1e').flatMap((block) => {
    const [head, ...rest] = block.split('\n')
    const [sha, date, subject] = (head ?? '').split('\x1f')
    if (!sha || !subject || !date) return []
    const same = rest.map((l) => l.trim()).filter((f) => want.has(f))
    const pr = /\(#(\d+)\)\s*$/.exec(subject)?.[1]
    return same.length ? [{ sha, subject, date, files: same, ...(pr && { pr: Number(pr) }) }] : []
  })
}

/** 합친 PR의 줄 (새것부터). 많으면 앞의 것만 적고 나머지는 수로 알린다 */
export function mergedLines(merged: MergedPr[]): string {
  const more = merged.length - MERGED_MAX
  return [
    ...merged.slice(0, MERGED_MAX).map((m) => `- merged ${m.pr ? `PR #${m.pr} ` : ''}${m.sha} (${m.date.slice(0, 10)}) "${m.subject}": ${m.files.join(', ')}`),
    ...(more > 0 ? [`- and ${more} more (git log origin/main --since="${RECENT_DAYS} days ago" -- <file>)`] : []),
  ].join('\n')
}

/** 열린 대화와의 겹침을 중앙에게 알리는 글 (409): 거기로 보내거나, 묻고 overlapOk로 다시. 합친 PR은 막는 까닭이 아니라 함께 알리기만 한다 (12/27) */
export function overlapMessage(open: { chat: Stored; files: string[] }[], merged: MergedPr[]): string {
  return [
    'Not opened: open work changes the same files (11/30 table: open a new one only after this check).',
    ...open.map((o) => `- open conversation 「${o.chat.title}」 ${o.chat.id}${o.chat.pr ? ` (PR #${o.chat.pr.number})` : ''}: ${o.files.join(', ')} → if it is the same work, chat_send to it instead`),
    'Otherwise ask the user. Only if the user still wants a new sub-conversation, call chat_open again with overlapOk: true.',
    ...(merged.length ? ['For your information, not a reason to ask: recently merged pull requests also changed these files.', mergedLines(merged)] : []),
  ].join('\n')
}

/** 새 대화의 첫 지시에 붙이는 합친 PR (12/27 사용자 결정: 막지 않고 알린다). 없으면 빈 글 */
export function mergedContext(merged: MergedPr[]): string {
  return merged.length ? `[Added by the app: pull requests merged into main in the last ${RECENT_DAYS} days changed the files this task names. Your branch starts from the latest main and already has them. Before you change these files, read what each one changed (git show <commit>), and do not repeat or undo it. If the task conflicts with one of them, say so in your report.]\n${mergedLines(merged)}` : ''
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * 장부 항목이 이 절 · 파일을 말하는가. 절 제목(두 글자 한국어 제목도)은 글 안에 있으면, 파일 경로 · 이름은 낱말 · 경로의 경계에서만 맞춘다
 * ("App"이 "Apple"에, "api"가 "rapid"에 걸리지 않게)
 */
export function mentions(d: Pick<CentralDecision, 'words'>, about: AboutEntry[], files: string[]): boolean {
  const titles = about.flatMap((e) => [e.md.title.ko, e.md.title.en]).filter((w) => w.trim().length >= 2)
  if (titles.some((w) => d.words.includes(w))) return true
  const names = [...about.map((e) => e.key), ...files.flatMap((f) => [f, path.basename(f), path.basename(f).replace(/\.\w+$/, '')])].filter((w) => w.length >= 2)
  return names.some((w) => new RegExp(`(?<![\\w.-])${escape(w)}(?![\\w-])`).test(d.words))
}

/**
 * 첫 지시에 붙이는 글: 그 파일들의 소개 절 요약 · 지킬 것과 관련 의도 장부 항목(지금 기준인 것만 넘긴다). 붙일 것이 없으면 빈 글.
 * root = 앱 저장소 (소개 절을 읽는 곳)
 */
export function openContext(root: string, files: string[], ledger: CentralDecision[]): string {
  if (!files.length) return ''
  const { entries } = readAboutEntries(root)
  const about = [...new Map(files.flatMap((f) => aboutFind(entries, { file: f })).map((e) => [e.key, e])).values()]
  const related = ledger.filter((d) => mentions(d, about, files))
  return [
    ...(about.length ? [`[Added by the app: the About sections (the app's source of truth) for the files this task names. Keep the change consistent with them and update them in the same PR if the behavior changes. Full text: pnpm agent:about <key>]`, ...about.slice(0, ABOUT_MAX).map((e) => aboutText(e))] : []),
    ...(related.length ? ['[Added by the app: the user\'s lasting decisions on these, verbatim (intent ledger)]', ...related.map((d) => `${d.n}. (${d.date}) "${d.words}"`)] : []),
  ].join('\n\n')
}
