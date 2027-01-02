// 도는 앱의 버전을 에이전트에게 알린다 (2026-11-29 0½단계 ②, 요구 "서버 앱이 늦어져 에이전트가 헷갈리지 않게").
// 앱 고치기 대화는 작업 사본(main 기준 새 코드)을 읽고 고치는데, 화면과 서버 API는 지금 도는 앱(옛 버전일 수 있다)의 것이다.
// 그래서 앱 고치기 · 중앙 대화의 차례 머리에 한 줄을 붙이고(agentVersionHead.ts), 같은 것을 GET /api/app/version과 MCP app_version이 답한다.
import type { AppCommit, AppVersion } from '@rw/core/contract/app'
import { prOf } from './deviceBuild.js'
import { git, GIT_TIMEOUT } from './git.js'
import { stamp } from './restartLog.js'

/** 차례 머리 한 줄의 표시. 같은 표시로 시작하는 옛 줄은 새 줄을 붙일 때 지운다 */
export const VERSION_MARK = '[App version]'

const short = (sha: string): string => sha.slice(0, 7)
const read = (root: string, args: string[]): Promise<string> => git(root, args, { timeout: GIT_TIMEOUT.read })

/** 커밋의 업데이트 번호는 바뀌지 않는다 */
const prs = new Map<string, number | null>()
async function commitOf(root: string, sha: string): Promise<AppCommit> {
  let pr = prs.get(sha)
  if (pr === undefined) {
    try { pr = prOf(await read(root, ['log', '-1', '--format=%s', sha, '--'])) ?? null; prs.set(sha, pr) } catch { pr = null }
  }
  return { commit: short(sha), ...(pr && { pr }) }
}

export type VersionFacts = Pick<AppVersion, 'running' | 'main' | 'upstream' | 'behind' | 'work'>

/**
 * root = 앱 저장소(도는 앱의 폴더), running = 도는 커밋, work = 물은 대화의 작업 폴더(앱 고치기 대화의 작업 사본, 중앙은 앱 저장소 자신).
 * main은 이 컴퓨터가 마지막으로 받은 것(받기는 하지 않는다: 차례마다 부르므로). 읽지 못한 칸은 뺀다
 */
export async function versionFacts(root: string, running: string, work?: string): Promise<VersionFacts> {
  const out: VersionFacts = { running: await commitOf(root, running) }
  let main: string | undefined
  try {
    const upstream = await read(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']).catch(() => 'origin/main')
    main = await read(root, ['rev-parse', '--verify', '--quiet', `${upstream}^{commit}`])
    out.upstream = upstream
  } catch { /* 받는 곳이 없는 저장소 */ }
  if (main) {
    out.main = await commitOf(root, main)
    try { out.behind = Number(await read(root, ['rev-list', '--count', `${running}..${main}`, '--'])) } catch { /* 모르는 커밋 */ }
  }
  if (work) {
    try {
      const commit = await read(work, ['rev-parse', 'HEAD'])
      const branch = await read(work, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '')
      const [behind, ahead] = main ? (await read(work, ['rev-list', '--left-right', '--count', `${main}...${commit}`, '--']).catch(() => '')).split(/\s+/).filter(Boolean).map(Number) : []
      out.work = { commit: short(commit), ...(branch && branch !== 'HEAD' && { branch }), ...(behind !== undefined && ahead !== undefined && { behind, ahead }) }
    } catch { /* 작업 폴더가 아직 없거나 git이 아니다 */ }
  }
  return out
}

const named = (c: AppCommit): string => `${c.commit}${c.pr ? ` (#${c.pr})` : ''}`
const commits = (n: number): string => `${n} commit${n === 1 ? '' : 's'}`
/** 받는 브랜치의 이름 (origin/main → main). 앱 폴더가 main이 아닌 브랜치에 있으면 그 브랜치 이름으로 적는다 */
const baseName = (upstream: string | undefined): string => upstream?.split('/').slice(1).join('/') || 'main'

/** 다시 켜기를 지금 미루는 까닭 (routes/settings.ts의 restartDelays가 그때그때 판단한다) */
export type RestartDelay =
  /** 사용자가 고른 간격: 이 시각(ms) 전에는 쉬지 않는 한 다시 켜지 않는다 */
  | { kind: 'gap'; until: number }
  /** 「쉴 때만」 */
  | { kind: 'idle' }
  /** 앱 터미널에서 명령이 돈다 */
  | { kind: 'terminal' }
  /** 처리 중인 요청 때문에 방금 미뤘다 */
  | { kind: 'work' }
  /** 열린 창이 때를 정한다 */
  | { kind: 'window' }
  /** 앱 업데이트 확인이 꺼져 있고 열린 창도 없다 */
  | { kind: 'manual' }
  /** 서비스로 돌지 않아 스스로 다시 켜지 못한다 */
  | { kind: 'cannot' }

const delayText = (d: RestartDelay): string => {
  switch (d.kind) {
    case 'gap': return `while the app is in use or agents work, it restarts only after ${stamp(new Date(d.until)).slice(0, 16)} (local time of the app's computer; the restart interval in the settings)`
    case 'idle': return 'the user chose to restart only when the app is not in use and no agent is working, so there is no set time'
    case 'terminal': return 'a command is running in the app terminal, and the restart waits until it finishes'
    case 'work': return 'the app is still processing a request'
    case 'window': return 'an app window is open, and that window asks for the restart (not while it has unsaved edits or is asleep), so there is no set time'
    case 'manual': return 'automatic app updates are off and no app window is open, so it waits for the user'
    case 'cannot': return 'this app does not run as a service and cannot restart by itself, so the user has to restart it'
  }
}
/** 미루는 까닭을 이은 글. 까닭이 없으면 undefined */
export const delaysText = (delays: RestartDelay[]): string | undefined => delays.length ? delays.map(delayText).join('; ') : undefined

/**
 * 차례 머리 한 줄: 「도는 앱 = 커밋(#PR), main보다 N개 뒤, 네 작업 사본 = 커밋」.
 * delays = 다시 켜기를 미루는 까닭. 줄의 글로만 답한다: AppVersion에 칸을 더하면 옛 입구가 답을 통째로 못 읽는다 (strict)
 */
export function versionLine(v: Omit<AppVersion, 'line'>, delays: RestartDelay[] = []): string {
  const base = baseName(v.upstream)
  const parts = [`${VERSION_MARK} Running app = ${named(v.running)}`]
  if (v.main && v.behind !== undefined) parts.push(v.behind > 0 ? `${commits(v.behind)} behind ${base} (${v.main.commit}${v.main.pr ? `, #${v.main.pr}` : ''})` : `same as ${base}`)
  let line = parts.join(', ')
  if (v.work) {
    const w = v.work
    const gap = w.behind === undefined || w.ahead === undefined ? '' : w.behind || w.ahead ? ` (${[w.behind ? `${w.behind} behind ${base}` : '', w.ahead ? `${w.ahead} ahead` : ''].filter(Boolean).join(', ')})` : ` (same as ${base})`
    line += `; your work copy = ${w.commit}${w.branch ? ` on ${w.branch}` : ''}${gap}`
  }
  line += '.'
  const stale = (v.behind ?? 0) > 0 || (!!v.work && v.work.commit !== v.running.commit)
  if (stale) line += ' The screens and the server API you can reach are the running app, not your work copy.'
  // 기다리는 대화가 0이면(막 끝남) 곧 다시 시작한다. 미루는 까닭이 있으면 「곧」이라고 하지 않는다 (2027-01-02 피드백)
  const why = delaysText(delays)
  if (v.waiting && v.waiting.chats > 0) line += ` A newer build is ready; the restart has waited for ${v.waiting.chats} working conversation(s) since ${v.waiting.since}.`
  else if (v.prepared && !v.waiting && why) line += ` A newer build is ready, but the restart is put off: ${why}.`
  else if (v.prepared || v.waiting) line += ' A newer build is ready and the app restarts into it shortly.'
  return line
}

/** 지시 글에서 버전 줄을 뺀다: 에이전트가 읽지 못하고 되돌아온 지시는 줄 없이 저장하고, 다음에 넘길 때 그때의 줄을 새로 붙인다 */
export function withoutVersionLine(prompt: string): string {
  // 앱이 붙인 맨 앞 한 줄만 뺀다: 사용자가 쓴 글 안의 같은 말로 시작하는 줄은 그대로 둔다
  if (!prompt.startsWith(VERSION_MARK)) return prompt
  const end = prompt.indexOf('\n')
  return end < 0 ? '' : prompt.slice(end + 1).replace(/^\n+/, '')
}

/** 지시 글 앞에 버전 한 줄을 붙인다 (남아 있던 옛 줄은 지워 같은 줄이 두 번 붙지 않게) */
export function withVersionLine(prompt: string, line: string): string {
  return `${line}\n\n${withoutVersionLine(prompt)}`
}

/** app_merge의 답 (에이전트가 읽는다): 합쳤지만 도는 앱에는 아직 없다는 것을 분명히 */
export function mergedNote(m: { number: number; sha: string; inApp?: boolean | undefined; running?: string | undefined }): string {
  const head = `Merged PR #${m.number} by squash (${short(m.sha)}).`
  if (m.inApp) return `${head} The running app already includes it.`
  return `${head} Merged, but NOT in the running app yet: the screens and the server API still run the old version until the app restarts (it picks up the new version by itself and restarts once the working conversations finish; it waits for them at most 20 minutes from when it starts waiting, but the restart interval or "only when idle" in the settings, a command in the app terminal or an open app window can put off that start for hours, and turns that would start during that wait queue until the restart). Do not check the change against the running app before that.${m.running ? ` ${m.running}` : ''} Ask app_version to see when the running app has it.`
}
