/**
 * 격리에 막힌 일의 길 (명세 138 PR 2). 막힌 답에 길 하나를 붙이고, 되풀이해 막힌 일을 환경마다 세어 화면에 모아 보인다.
 * 길은 셋이다: ① 그 일을 맡는 앱 도구 ② 한 번이면 되는 일의 허락 카드 ③ 폴더 · 사이트 청하기(env_request).
 * 알리기만 한다: 막는 것은 격리와 agentPolicy.ts다. 여기서 잘못 읽어도 열리거나 닫히는 것은 없고, 격리 밖에서 명령을 돌리는 길도 없다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CHAT_ENVS, shellSegments, shellWords, type ChatEnv } from '@rw/core'
import { EnvBlocked } from '@rw/core/contract/envFolders'
import { siteOf } from './envNet.js'
import { writeAtomic } from './fsutil.js'
import { lockedSay } from './guideLocks.js'

/** 운영체제의 격리가 막은 글 (셸 · 파이썬 · 노드가 모두 이 말을 쓴다) */
export const shellRefused = (text: string): boolean => /operation not permitted/i.test(text)
/** 격리의 접속 문이 막은 글 */
const netRefused = (text: string): boolean => /blocked by (the )?(sandbox )?network|blocked-by-allowlist|CONNECT tunnel failed, response 403|Received HTTP code 403 from proxy/i.test(text)
/** 격리가 로그인 파일을 가려 git · gh가 로그인하지 못한 글: 앱 도구가 맡는 일일 때만 알린다 */
const signInRefused = (text: string): boolean => /could not read Username|terminal prompts disabled|Authentication failed for|gh auth login/i.test(text)

/**
 * 맥의 인증서 확인 서비스에 닿지 못한 글 (12/25 명세 136 C7에서 확인). 격리는 그 서비스를 열지 않는다 (열면 격리 밖으로 나가는 길이 된다).
 * 운영체제에 인증서를 묻는 프로그램(pip 24.2부터 · Go로 만든 도구)은 사이트가 열려 있어도 이 오류로 끝난다. 인증서 확인을 끄지 않고 되는 길을 알린다
 */
const trustRefused = (text: string): boolean => /OSStatus -26276/.test(text)
/** 출력의 끝만 남긴 pip 설치: 그 오류 번호는 위쪽 줄에 있어 보이지 않고, 색인을 읽지 못했다는 끝 줄만 남는다 (12/25 검토) */
const pipNoIndex = (command: string, text: string): boolean => /\bpip3?\b[^|;&]*\binstall\b/.test(command) && /\(from versions: none\)/.test(text)
const PIP_SAY = 'pip could not read the package index. In this sandbox that is usually the certificate check of pip 24.2 or later (the full output shows OSStatus -26276): add --use-deprecated=legacy-certs to pip, or install with uv. Never turn certificate checking off. If the package name is wrong, fix the name.'
const TRUST_SAY = 'The sandbox does not let programs ask the macOS certificate service, so this program could not check the certificate (the site itself is not refused). For Python packages, check with the bundled certificates instead: add --use-deprecated=legacy-certs to pip (pip 24.2 or later), or install with uv. Never turn certificate checking off. For another program, tell the user.'

export type BlockedKind = ChatEnv
/** 앱의 도구가 맡는 일 (실제로 돈 git · gh 조각 → 도구). 대화 종류마다 있는 도구만 */
const APP_TOOLS: Record<BlockedKind, readonly (readonly [RegExp, string])[]> = {
  app: [[/^gh pr merge\b/, 'app_merge'], [/^gh pr close\b/, 'pr_close'], [/^gh pr comment\b/, 'pr_comment'], [/^gh (pr checks|run)\b/, 'app_checks'], [/^git push\b|^gh pr create\b/, 'app_submit'], [/^git (fetch|pull)\b/, 'app_sync'], [/^gh /, 'github_read']],
  central: [[/^git (fetch|pull)\b/, 'repo_pull'], [/^gh pr close\b/, 'pr_close'], [/^gh pr comment\b/, 'pr_comment'], [/^gh /, 'github_read']],
  project: [[/^git push\b|^gh pr\b/, 'confirm_ask']],
}
/** 줄에서 git · gh 를 돌리는 조각만: 찾는 말이나 커밋 글에 든 낱말로 엉뚱한 도구를 권하지 않는다 (12/27 검토) */
const ranGit = (command: string): string[] => shellSegments(command).map((s) => {
  const w = shellWords(s.replace(/^[\s({!]+|[\s)}]+$/g, ''))
  // 앞말과, env · timeout · command 에 붙은 옵션 · 시간(60 · 1.5m)을 건너뛴다
  let at = 0, wraps = false
  for (; at < w.length; at++) {
    const x = w[at]!, name = path.basename(x)
    if (/^(?:env|g?timeout|command|sudo)$/.test(name)) { wraps = true; continue }
    if (!/^(?:[A-Za-z_]\w*=.*|do|then|else|if|while|until|time|!)$/s.test(x) && !(wraps && /^(?:-.*|\d+(?:\.\d+)?[smhd]?)$/s.test(x))) break
  }
  const prog = path.basename(w[at] ?? '')
  return /^(?:git|gh)$/.test(prog) ? [prog, ...w.slice(at + 1)].join(' ') : ''
}).filter(Boolean)

/** 보일 수 있는 경로 꼴만: 제어 문자 · 보이지 않는 글자가 들었거나 너무 길면 자리로 보지 않는다 */
const PATH_MAX = 300
const pathLike = (p: string | undefined): string | undefined => {
  const s = p?.trim().replace(/^~(?=\/)/, os.homedir())
  return s && s.length <= PATH_MAX && path.isAbsolute(s) && !/[\p{C}\p{Zl}\p{Zp}]/u.test(s) ? path.normalize(s) : undefined
}
/** 막힌 자리: 실패한 답의 오류 줄에서 절대 경로를 찾는다 (cat: /x: Operation… · Operation not permitted: '/x' · open '/x') */
function placeIn(text: string): string | undefined {
  const line = text.split(/\\n|\n/).find(shellRefused) ?? ''
  const quoted = line.match(/not permitted[^'"`]*\\?['"`]((?:\/|~\/)[^'"`\\]+)/i)?.[1], before = line.match(/((?:\/|~\/)[^:'"`\\]+)['"`]?\s*:\s*operation not permitted/i)?.[1]
  return pathLike(quoted ?? before)
}
/** 글 속 주소의 호스트만: 로그인 · 경로 · 물음은 버린다 */
function hostIn(s: string): string | undefined {
  const url = s.match(/\bhttps?:\/\/[^\s'"`<>]+/i)?.[0]
  try { const h = url && new URL(url).hostname.toLowerCase(); return h && /^[a-z0-9.-]{1,253}$/.test(h) ? h : undefined } catch { return undefined }
}
/** 장부에 적을 자리: 앱이 실제로 있는 폴더(없으면 그 부모)로 확인한 것만, 벽 밖일 때만, 글이 아니라 확인한 폴더를 적는다 */
export function ledgerFolder(at: string, inOpen: (p: string) => boolean): string | undefined {
  for (const p of [at, path.dirname(at)]) try {
    const real = fs.realpathSync.native(p)
    if (fs.statSync(real).isDirectory()) return !inOpen(real) && real !== '/' ? pathLike(real) : undefined
  } catch { /* 없는 자리: 부모를 본다 */ }
  return undefined
}

/** 명령의 프로그램 이름만 (인자에는 열쇠나 글이 들 수 있어 남기지 않는다) */
export function programOf(command: string): string {
  // 앞의 cd와 환경 변수를 뗀다. 따옴표 · 치환이 섞여 어디까지가 값인지 모르면 이름을 적지 않는다
  const lead = /^\s*(?:cd\s+(?:[^\s"'`$()\\;&|]|"[^"`$\\]*"|'[^']*')+\s*(?:&&|;)|[A-Za-z_]\w*=(?:[^\s"'`$()\\]|"[^"`$\\]*"|'[^']*')*(?=\s))\s*/
  let rest = command
  while (lead.test(rest)) rest = rest.replace(lead, '')
  const first = rest.trim().split(/\s+/)[0] ?? '', name = path.basename(first)
  return /^[\w./+-]+$/.test(first) && /^[\w.+-]{1,40}$/.test(name) ? name : 'shell'
}

const STOP = 'Do not retry or look for another way.'
export interface BlockedStep { kind: BlockedKind; command: string; text: string; inWork: (p: string) => boolean; inOpen: (p: string) => boolean; /** 지금 잠긴 지침 (guideLocks.ts) */ locked?: readonly string[] }
/** 막힌 명령 하나의 자리와 길 하나. 격리가 막은 답이 아니면 없다. place = 이 대화에서 되풀이를 세는 자리, log = 장부에 적을 자리 (없으면 적지 않는다) */
export function routeFor(o: BlockedStep): { place: string; log?: string | undefined; say: string } | undefined {
  if (trustRefused(o.text)) return { place: '', say: TRUST_SAY } // 자리가 아니라 되풀이를 세지 않는다
  if (pipNoIndex(o.command, o.text)) return { place: '', say: PIP_SAY }
  const refused = shellRefused(o.text) || netRefused(o.text)
  if (!refused && !signInRefused(o.text)) return undefined
  const at = placeIn(o.text), host = shellRefused(o.text) ? undefined : hostIn(o.text) ?? hostIn(o.command)
  const ran = ranGit(o.command), tool = APP_TOOLS[o.kind].find(([re]) => ran.some((x) => re.test(x)))?.[1]
  const place = at ?? host ?? ''
  // 잠긴 지침: 셸의 오류는 상대 경로만 적을 때가 많다. 오류 줄에 그 파일이 적혔을 때만 본다
  const words = shellRefused(o.text) ? (o.text.split(/\\n|\n/).find(shellRefused) ?? '').toLowerCase().split(/[\s'"`:]+/).map((x) => x.replace(/^(?:\.\/)+/, '')) : []
  const guide = o.locked?.find((f) => f.toLowerCase() === (shellRefused(o.text) ? at?.toLowerCase() : '') || words.some((x) => /\w/.test(x) && (f.toLowerCase() === x || f.toLowerCase().endsWith(`/${x}`))))
  if (guide) return { place: guide, say: `The isolation refused this write. ${lockedSay(path.basename(guide))}` }
  // 라이브러리 대화와 한 가지만 시킨 대화는 project지만 confirm_ask가 없다 (12/26 피드백)
  if (tool) return { place: tool, log: tool, say: `The isolation refused this command. The app does this work itself: use the tool ${tool}${tool === 'confirm_ask' ? ' (with only "push" to push the branch without a pull request)' : ''}. If this conversation does not have that tool, tell the user what is left to do. ${STOP}` }
  if (!refused) return undefined
  if (!at && !shellRefused(o.text)) return { place, log: host && siteOf(host), say: host && /^(localhost|127\.)/.test(host)
    ? `Commands cannot connect to this computer. Read app data with the workbench MCP tools. ${STOP}`
    : `The isolation did not let this command connect${host ? ` to ${host}` : ''}. If this environment has a site list, call env_request with want "site", the host and the reason. If it has none, the app itself asked the user on a permission card and the answer was no. ${STOP}` }
  return { place, log: at && ledgerFolder(at, o.inOpen), say: folderSay(at, o) }
}
/** 막힌 폴더의 길 하나 */
export function folderSay(at: string | undefined, o: Pick<BlockedStep, 'inWork' | 'inOpen'>): string {
  if (at && o.inWork(at)) return `The isolation refused ${at}. Inside the work folder only protected places are closed (git hooks and settings, or everything if this conversation is read-only), and no request opens them. Continue without it, or tell the user what you need. ${STOP}`
  const want = at && o.inOpen(at) ? 'want "write" (this folder is open for reading only)' : 'want "read", or "write" if you must change files there'
  return `The isolation refused ${at ?? 'a place outside the folders of this environment'}. If you need it, call env_request with the folder, ${want}, and the reason, then go on with other work; the user answers on a card. ${STOP}`
}
/** 같은 자리가 되풀이해 막히면 멈추게 한다 */
export const againSay = (n: number): string => n < 2 ? '' : ` This place was refused ${n} times in this conversation. Stop trying it now.`

const KEEP_MS = 30 * 24 * 60 * 60_000, KEEP = 100, COUNT_MAX = 99
/** 되풀이해 막힌 일의 장부 (이 컴퓨터의 설정 폴더). 명령 글은 적지 않는다. 날은 하루 단위이고 수는 99에서 멈춰, 같은 날 되풀이해 막혀도 파일을 끝없이 다시 쓰지 않는다. 읽지 못하는 파일이면 새로 센다: 화면에 보이기만 하는 값이다 */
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
      const all = read(), l = all[env] ?? [], had = l.find((x) => x.program === program && x.place === place)
      const row = { program, place, count: Math.min(COUNT_MAX, (had?.count ?? 0) + 1), at: `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z` }
      if (had && had.count === row.count && had.at === row.at) return
      try { writeAtomic(file, JSON.stringify({ ...all, [env]: [row, ...l.filter((x) => x !== had)].slice(0, KEEP) }, null, 1), { mode: 0o600 }) } catch { /* 세지 못해도 대화는 이어 간다 */ }
    },
    often: (env) => (read()[env] ?? []).filter((x) => x.count > 1).sort((a, b) => b.count - a.count).slice(0, 10),
  }
}
