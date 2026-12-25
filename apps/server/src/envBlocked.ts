/**
 * 격리에 막힌 일의 길 (명세 138 PR 2). 막힌 답에 길 하나를 붙이고, 되풀이해 막힌 일을 환경마다 세어 화면에 모아 보인다.
 * 길은 셋이다: ① 그 일을 맡는 앱 도구 ② 한 번이면 되는 일의 허락 카드 ③ 폴더 · 사이트 청하기(env_request).
 * 알리기만 한다: 막는 것은 격리와 agentPolicy.ts다. 여기서 잘못 읽어도 열리거나 닫히는 것은 없고, 격리 밖에서 명령을 돌리는 길도 없다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CHAT_ENVS, type ChatEnv } from '@rw/core'
import { EnvBlocked } from '@rw/core/contract/envFolders'
import { writeAtomic } from './fsutil.js'

/** 운영체제의 격리가 막은 글 (셸 · 파이썬 · 노드가 모두 이 말을 쓴다) */
export const shellRefused = (text: string): boolean => /operation not permitted/i.test(text)
/** 격리의 접속 문이 막은 글 */
const netRefused = (text: string): boolean => /blocked by (the )?(sandbox )?network|blocked-by-allowlist|CONNECT tunnel failed, response 403|Received HTTP code 403 from proxy/i.test(text)
/** 격리가 로그인 파일을 가려 git · gh가 로그인하지 못한 글: 앱 도구가 맡는 일일 때만 알린다 */
const signInRefused = (text: string): boolean => /could not read Username|terminal prompts disabled|Authentication failed for|gh auth login/i.test(text)

export type BlockedKind = ChatEnv
/** 앱의 도구가 맡는 일 (명령 → 도구). 대화 종류마다 있는 도구만 */
const APP_TOOLS: Record<BlockedKind, readonly (readonly [RegExp, string])[]> = {
  app: [[/\bgh\s+pr\s+merge\b/, 'app_merge'], [/\bgh\s+(pr\s+checks|run)\b/, 'app_checks'], [/\bgit\s+push\b|\bgh\s+pr\s+create\b/, 'app_submit'], [/\bgit\s+(fetch|pull)\b/, 'app_sync']],
  central: [[/\bgit\s+(fetch|pull)\b/, 'repos_pull'], [/\bgh\s/, 'gh_read']],
  project: [[/\bgit\s+push\b|\bgh\s+pr\b/, 'confirm_ask']],
}

/** 막힌 자리: 오류 글에서 절대 경로를 찾는다 (cat: /x: Operation… · Operation not permitted: '/x' · open '/x') */
function placeIn(text: string): string | undefined {
  const line = text.split(/\\n|\n/).find(shellRefused) ?? ''
  const quoted = line.match(/not permitted[^'"`]*\\?['"`]((?:\/|~\/)[^'"`\\]+)/i)?.[1], before = line.match(/((?:\/|~\/)[^:'"`\\]+)['"`]?\s*:\s*operation not permitted/i)?.[1]
  return (quoted ?? before)?.trim().replace(/^~(?=\/)/, os.homedir())
}
const hostIn = (s: string): string | undefined => s.match(/\bhttps?:\/\/([a-z0-9.-]+)/i)?.[1]?.toLowerCase()

/** 명령의 프로그램 이름만 (인자에는 열쇠나 글이 들 수 있어 남기지 않는다) */
export function programOf(command: string): string {
  const last = command.replace(/^\s*(cd\s+\S+\s*(&&|;)\s*)+/, '').trim().split(/\s+/).find((w) => !/^[A-Za-z_]\w*=/.test(w)) ?? '', name = path.basename(last)
  return /^[\w.+-]{1,40}$/.test(name) ? name : 'shell'
}

const STOP = 'Do not retry or look for another way.'
export interface BlockedStep { kind: BlockedKind; command: string; text: string; inWork: (p: string) => boolean; inOpen: (p: string) => boolean }
/** 막힌 명령 하나의 자리와 길 하나. 격리가 막은 답이 아니면 없다 */
export function routeFor(o: BlockedStep): { place: string; say: string } | undefined {
  const refused = shellRefused(o.text) || netRefused(o.text)
  if (!refused && !signInRefused(o.text)) return undefined
  const at = placeIn(o.text), host = shellRefused(o.text) ? undefined : hostIn(o.text) ?? hostIn(o.command)
  const tool = APP_TOOLS[o.kind].find(([re]) => re.test(o.command))?.[1]
  const place = at ?? host ?? ''
  if (tool) return { place: tool, say: `The isolation refused this command. The app does this work itself: use the tool ${tool}. ${STOP}` }
  if (!refused) return undefined
  if (!at && !shellRefused(o.text)) return { place, say: host && /^(localhost|127\.)/.test(host)
    ? `Commands cannot connect to this computer. Read app data with the workbench MCP tools. ${STOP}`
    : `The isolation did not let this command connect${host ? ` to ${host}` : ''}. If this environment has a site list, call env_request with want "site", the host and the reason. If it has none, the app itself asked the user on a permission card and the answer was no. ${STOP}` }
  return { place, say: folderSay(at, o) }
}
/** 막힌 폴더의 길 하나 */
export function folderSay(at: string | undefined, o: Pick<BlockedStep, 'inWork' | 'inOpen'>): string {
  if (at && o.inWork(at)) return `The isolation refused ${at}. Inside the work folder only protected places are closed (git hooks and settings, or everything if this conversation is read-only), and no request opens them. Continue without it, or tell the user what you need. ${STOP}`
  const want = at && o.inOpen(at) ? 'want "write" (this folder is open for reading only)' : 'want "read", or "write" if you must change files there'
  return `The isolation refused ${at ?? 'a place outside the folders of this environment'}. If you need it, call env_request with the folder, ${want}, and the reason, then go on with other work; the user answers on a card. ${STOP}`
}
/** 같은 자리가 되풀이해 막히면 멈추게 한다 */
export const againSay = (n: number): string => n < 2 ? '' : ` This place was refused ${n} times in this conversation. Stop trying it now.`

const KEEP_MS = 30 * 24 * 60 * 60_000, KEEP = 100
/** 되풀이해 막힌 일의 장부 (이 컴퓨터의 설정 폴더). 명령 글은 적지 않는다. 읽지 못하는 파일이면 새로 센다: 화면에 보이기만 하는 값이다 */
export function blockedLog(configDir: string): { add(env: ChatEnv, program: string, place: string): void; often(env: ChatEnv): EnvBlocked[] } {
  const file = path.join(configDir, 'env-blocked.json')
  const read = (): Partial<Record<ChatEnv, EnvBlocked[]>> => {
    let raw: unknown
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return {} }
    const out: Partial<Record<ChatEnv, EnvBlocked[]>> = {}
    for (const env of CHAT_ENVS) {
      const l: unknown = raw && typeof raw === 'object' ? Reflect.get(raw, env) : undefined
      out[env] = (Array.isArray(l) ? l : []).flatMap((x: unknown) => { const r = EnvBlocked.safeParse(x); return r.success && Date.now() - Date.parse(r.data.at) < KEEP_MS ? [r.data] : [] })
    }
    return out
  }
  return {
    add(env, program, place) {
      if (!place) return
      const all = read(), l = all[env] ?? [], at = new Date().toISOString(), dir = path.isAbsolute(place) && path.extname(place) ? path.dirname(place) : place
      const had = l.find((x) => x.program === program && x.place === dir)
      const next = [{ program, place: dir, count: (had?.count ?? 0) + 1, at }, ...l.filter((x) => x !== had)].slice(0, KEEP)
      try { writeAtomic(file, JSON.stringify({ ...all, [env]: next }, null, 1)) } catch { /* 세지 못해도 대화는 이어 간다 */ }
    },
    often: (env) => (read()[env] ?? []).filter((x) => x.count > 1).sort((a, b) => b.count - a.count).slice(0, 10),
  }
}
