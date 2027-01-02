/**
 * 앱이 다시 켜져도 남는 허락 카드 (11/28 사용자 결정 "다시 켠 뒤 허락 카드").
 *
 * 예전에는 앱이 다시 켜지면 기다리던 허락 · 계획 카드를 「답하기 전에 멈춤」(거절)으로 닫았고, 그래서 업데이트도 카드에 답할 때까지
 * 미뤘다(11/20 "미루자"). 이제는 물을 때 작업 폴더의 상태(base)와 그 호출의 지문(match)을 적어 두고, 다시 켜진 뒤 카드를 그대로 띄운다.
 * 사용자가 답하면 같은 세션을 이어 가고, 허락했으면 「글자까지 같은 호출」만 한 번 묻지 않고 통과시킨다(preAllowed).
 * 카드에는 물은 뒤 바뀐 것(since: 작업 폴더의 파일 · 브랜치의 커밋 · main의 새 커밋 · CI)을 보인다.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { AskSince } from '@rw/core/contract/agentChats'
import { cutCommand, cutInput } from './agentAskFull.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'

/** 물을 때의 작업 폴더: HEAD, 받아 둔 main, 커밋하지 않은 고침(파일 → 내용 해시, 추적하지 않는 새 파일 포함), PR 검사 */
export interface AskBase { head?: string; main?: string; files: Record<string, string>; ci?: string; many?: number }

/** 이보다 많이 바뀌면 세지 않는다 (켤 때 느려지지 않게) · 이보다 큰 파일은 내용 대신 크기와 수정 시각 · 카드에 적는 파일 수 */
const MAX_FILES = 2000
const BIG = 1024 * 1024
const LISTED = 50

/** 카드를 다시 띄우고 답을 이어 가는 데 필요한 것 (서버에만, 화면에는 보내지 않는다) */
export interface AskMeta {
  /** 호출의 지문: 도구 이름과 입력 전부. 다시 켠 뒤 이것과 똑같은 호출만 한 번 통과한다 */
  match: string
  /** 「늘」 허락의 열쇠 · 이름 · 켤 토글 (살아 있는 카드와 같게) */
  key: string; label: string; turnOn?: 'read' | 'web' | 'edit'
  plan?: true
  /** 요약에서 잘렸고 열쇠에도 없는 명령의 전문 (실행 카드, 12/23 agentAskFull.ts cutCommand): 카드의 「명령 전문 보기」가 쓴다 */
  cmd?: string
  /** 명령이 아닌 도구(Workflow 등)의 요약에서 잘린 입력의 전문 (1/2 agentAskFull.ts cutInput) */
  full?: string
  /** 시안 카드 (mockup_ask, agentMockupAsk.ts): 다시 부를 호출이 없고 바뀐 것도 세지 않는다 */
  mockup?: true
  base?: AskBase
}

/** 키 순서와 상관없는 JSON (지문이 입력 객체의 키 순서에 흔들리지 않게) */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

export const matchOf = (tool: string, input: Record<string, unknown>): string =>
  crypto.createHash('sha256').update(`${tool}\n${stable(input)}`).digest('hex')

/** 물을 때 적어 둘 것 (agentChatsRun.ts): 판정 v의 열쇠 · 이름 · 토글, 잘린 명령의 전문, 작업 폴더의 상태 */
export function askMetaOf(match: string, v: { summary: string; key: string; label: string; turnOn?: AskMeta['turnOn'] | undefined; plan?: string | undefined }, input: Record<string, unknown>, base: AskBase | undefined): AskMeta {
  const cmd = cutCommand(v.summary, v.key, input)
  const full = cutInput(v.summary, input)
  return { match, key: v.key, label: v.label, ...(cmd && { cmd }), ...(full && { full }),...(v.turnOn && { turnOn: v.turnOn }), ...(v.plan !== undefined && { plan: true as const }), ...(base && { base }) }
}

const quiet = <T>(p: Promise<T>): Promise<T | undefined> => p.catch(() => undefined)
const opts = { timeout: GIT_TIMEOUT.read }

async function mainRef(repo: string): Promise<string | undefined> {
  for (const ref of ['origin/main', 'origin/master', 'origin/HEAD']) {
    const r = await quiet(git(repo, ['rev-parse', '--verify', '--quiet', ref], opts))
    if (r) return r
  }
  return undefined
}

/** 커밋하지 않은 고침: 파일 → 내용 해시 (지운 파일은 'gone'). 줄 수가 아니라 내용으로 견주어 +1 −1 같은 고침도 놓치지 않는다 */
async function dirty(repo: string): Promise<{ files: Record<string, string>; many?: number }> {
  const out = await quiet(git(repo, ['status', '--porcelain', '-uall', '-z'], opts))
  const names: string[] = []
  const parts = (out ?? '').split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!
    if (p.length < 4) continue
    names.push(p.slice(3))
    if (p[0] === 'R' || p[0] === 'C') i++ // 옮긴 파일은 옛 이름이 뒤따른다
  }
  if (names.length > MAX_FILES) return { files: {}, many: names.length }
  const m: Record<string, string> = {}
  for (const f of names) {
    const st = fs.statSync(path.join(repo, f), { throwIfNoEntry: false })
    m[f] = !st?.isFile() ? 'gone' : st.size > BIG ? `${st.size}:${st.mtimeMs}` : crypto.createHash('sha1').update(fs.readFileSync(path.join(repo, f))).digest('hex')
  }
  return { files: m }
}

/** 화면에 보일 +n −n (HEAD와 견줌, 새 파일은 줄 수) */
async function counts(repo: string, files: string[]): Promise<Record<string, [number, number]>> {
  const m: Record<string, [number, number]> = {}
  const out = await quiet(git(repo, ['diff', 'HEAD', '--numstat', '--', ...files], opts))
  for (const line of (out ?? '').split('\n')) {
    const [a, r, ...f] = line.split('\t')
    if (f.length) m[f.join('\t')] = [Number(a) || 0, Number(r) || 0]
  }
  const tracked = new Set((await quiet(git(repo, ['ls-files', '--', ...files], opts)) ?? '').split('\n'))
  for (const f of files) {
    if (m[f]) continue
    if (tracked.has(f)) { m[f] = [0, 0]; continue } // HEAD와 같아짐 (고쳤다가 되돌림)
    const full = path.join(repo, f)
    const st = fs.statSync(full, { throwIfNoEntry: false })
    m[f] = [st?.isFile() && st.size <= BIG ? fs.readFileSync(full, 'utf8').split('\n').filter(Boolean).length : 0, 0]
  }
  return m
}

/** 물을 때의 상태. git 저장소가 아니면 비어 있는 것을 돌려준다 (바뀐 것을 셀 수 없음) */
export async function askBase(repo: string, ci?: string): Promise<AskBase> {
  const [head, main, d] = await Promise.all([quiet(git(repo, ['rev-parse', 'HEAD'], opts)), mainRef(repo), dirty(repo)])
  return { ...(head && { head }), ...(main && { main }), files: d.files, ...(d.many && { many: d.many }), ...(ci && { ci }) }
}

const count = async (repo: string, from: string, to: string): Promise<number> =>
  Number(await quiet(git(repo, ['rev-list', '--count', `${from}..${to}`], opts))) || 0

/** 다시 켜질 때 카드가 여럿이어도 저장소마다 origin을 한 번만 받는다 (ref 잠금이 부딪히지 않게) */
const fetching = new Map<string, Promise<unknown>>()
function fetchOnce(repo: string): Promise<unknown> {
  let p = fetching.get(repo)
  if (!p) {
    p = quiet(git(repo, ['fetch', '--quiet', 'origin'], { timeout: GIT_TIMEOUT.remote }))
    fetching.set(repo, p)
    void p.finally(() => setTimeout(() => fetching.delete(repo), 60_000).unref?.())
  }
  return p
}

/** 물은 뒤 바뀐 것. main은 받아 와서 본다(실패하면 받아 둔 것으로). 셀 수 없으면 error */
export async function sinceOf(repo: string, base: AskBase | undefined, ci?: string): Promise<AskSince> {
  if (!base?.head || !fs.existsSync(repo)) return { files: [], commits: 0, main: 0, error: t('물을 때의 상태가 없어 바뀐 것을 셀 수 없습니다', 'No record of the state when it asked, so changes cannot be counted') }
  await fetchOnce(repo)
  const [head, main, now] = await Promise.all([quiet(git(repo, ['rev-parse', 'HEAD'], opts)), mainRef(repo), dirty(repo)])
  // 너무 많으면 파일을 세지 않고 「많음」으로 (그때는 바뀐 것이 있다고 본다)
  const many = base.many ?? now.many
  const was = base.files ?? {}
  const moved = many ? [] : [...new Set([...Object.keys(was), ...Object.keys(now.files)])].filter((f) => was[f] !== now.files[f])
  const n = moved.length ? await counts(repo, moved) : {}
  const all: AskSince['files'] = moved.map((f) => ({ file: f, added: n[f]?.[0] ?? 0, removed: n[f]?.[1] ?? 0 }))
    .sort((a, b) => b.added + b.removed - (a.added + a.removed) || a.file.localeCompare(b.file))
  const files = all.slice(0, LISTED)
  const more = many ?? all.length - files.length
  // 브랜치가 움직였으면(새 커밋 · 되돌림) 그 사이 커밋 수, 되돌렸으면 최소 1
  const commits = head && head !== base.head ? Math.max(1, await count(repo, base.head, head)) : 0
  const mainNew = base.main && main && main !== base.main ? await count(repo, base.main, main) : 0
  return { files, ...(more > 0 && { more }), ...(many && { many: true }), commits, main: mainNew, ...(ci !== base.ci && (ci || base.ci) && { ci: { ...(base.ci && { from: base.ci }), ...(ci && { to: ci }) } }) }
}

export const nothingChanged = (s: AskSince): boolean => !s.error && !s.many && !s.more && !s.files.length && !s.commits && !s.main && !s.ci

/** 바뀐 파일 수 (적지 않은 것 포함) */
export const fileCount = (s: AskSince): number => s.files.length + (s.more ?? 0)

/**
 * 에이전트에게 보낼 바뀐 것 (영어). 파일 목록은 잘라 보내지 않고, 수만 알린 뒤 git으로 직접 보게 한다
 * (11/29 사용자 결정 "AI에게는 다 보내거나 git으로 직접 확인하라고": 목록이 길어지거나 잘려 빠지는 일이 없게)
 */
export function sinceText(s: AskSince | undefined): string {
  if (!s || s.error) return 'The app could not tell what changed in the meantime. Run git status and git log to check before you continue.'
  if (nothingChanged(s)) return 'Nothing changed in the work folder in the meantime.'
  const n = fileCount(s)
  const lines = [
    ...(n ? [`- ${n} uncommitted file(s) changed since you asked. Run git status and git diff to see exactly what changed.`] : []),
    ...(s.commits ? [`- the branch moved by ${s.commits} commit(s); run git log to see them`] : []),
    ...(s.main ? [`- main has ${s.main} new commit(s)`] : []),
    ...(s.ci ? [`- PR checks changed: ${s.ci.from ?? 'none'} -> ${s.ci.to ?? 'none'}`] : []),
  ]
  return `In the meantime these changed:\n${lines.join('\n')}`
}

/**
 * 다시 켠 뒤 답한 카드의 이어 갈 말 (agentChats.ts answerRestored에서 나눔, 12/9): 거절 · 계획 승인 · 허락마다.
 * 허락이면 같은 호출 하나만 묻지 않고 통과한다(preAllowed)고 알린다. 중앙이 답한 허락 카드는 중앙의 말로 적는다(계획 카드는 사용자만 답한다)
 */
export function restoredPrompt(it: { tool: string; summary: string; plan?: string | undefined; by?: 'central' | undefined; since?: AskSince | undefined }, answer: 'allow' | 'always' | 'deny', note?: string): string {
  const plan = it.plan !== undefined
  const what = plan ? 'your plan' : `this call: ${it.tool} · ${it.summary}`
  const who = !plan && it.by === 'central' ? 'The central conversation (not the user)' : 'The user' // 계획 카드는 사용자만 답한다 (11/30)
  const changed = sinceText(it.since)
  if (answer === 'deny') return `The app restarted while you were waiting for the user's answer about ${what}. ${who} declined${note ? ` and said: ${note}` : '.'} ${plan ? 'Revise the plan and ask again. Change nothing yet.' : 'Do not try it again in another way; continue without it or ask the user.'}\n\n${changed}`
  if (plan) return `The app restarted while your plan was waiting for approval. ${who} has now approved the plan; carry it out.\n\n${changed}\nCheck these changes first and adjust if they affect the plan.`
  return `The app restarted while you were waiting for permission for ${what}. ${who} has now allowed it.\n\n${changed}\nFirst check that the call is still right given these changes. If it is, make exactly the same call again (same tool, same input); it will run once without asking. If something else is right now, do that instead; a different call asks the user again.`
}
