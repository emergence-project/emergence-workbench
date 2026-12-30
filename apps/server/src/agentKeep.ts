/**
 * 앱이 다시 켜져도 사는 대화가 대화 파일에 적어 두는 것과, 새 버전이 에이전트 쪽을 얼마나 바꿨는지의 견줌 (명세 162).
 * 지킴이는 agentKeeper.ts, 다시 붙는 차례는 agentChatsRun.ts · agentChatsBase.ts
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import type { ChatMode, ChatWrite } from '@rw/core/contract/agentChats'
import type { Turn } from './agentRun.js'
import { appHostNames } from './agentLoopback.js'
import { LOOPBACK_DENIED, type SandboxPlan } from './agentSandbox.js'

/** 대화 파일의 저장 형식이나 연결 규칙이 바뀌어 옛 에이전트를 이어 받을 수 없게 되면 올린다 */
const RULES = 1
/** 다시 붙은 뒤 앱이 갑자기 꺼지는 일이 이만큼 이어지면 그 대화에 다시 붙지 않는다 (RESTART_RESUMES와 같은 수) */
export const KEEP_TRIES = 2
/** 다시 붙은 뒤 이만큼 켜져 있으면 그 대화 때문에 꺼지는 것이 아니라고 본다 */
export const KEEP_STEADY_MS = 60_000

/** 실행기의 메모리에만 있던 것: 아직 읽히지 않은 지시, 허락한 호출이 끝난 뒤 건넬 말, 비용을 셀 기준 세션 */
export interface KeepState { sent: { uuid: crypto.UUID; turn: Turn }[]; stamped: boolean; notes: [string, string][]; resumed?: string }

/** 에이전트를 연 때의 모양. wall = 막는 자리와 여는 자리, soon = 지침 · 앱 도구 · 에이전트 프로그램 */
export interface Shape { rules: number; wall?: { deny: string[]; open: string[]; rest: string }; soon: string }

/** 대화 파일에 적는 것 (화면에는 보내지 않는다). n = 처리한 지킴이의 마지막 줄 */
export interface Keep {
  id: string; n: number
  /** 연 때의 설정 · 때 · 모양 */
  key: string; write: ChatWrite; mode: ChatMode; at: string; shape: Shape
  /** 이번 차례: 시작한 때, 고치기 도구로 바꾼 파일, 결과를 기다리는 도구 호출, 넘긴 글과 마지막 글 */
  since: number; touched: string[]; calls?: string[]; given?: string[]; said?: string
  state?: KeepState
  /** 다시 붙은 뒤 앱이 갑자기 꺼진 수 */
  tries?: number
}

const hash = (x: unknown): string => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16)

/** 이 컴퓨터의 주소와 이름은 네트워크가 바뀌면 달라진다: 새 버전이 바꾼 것이 아니라 견주지 않는다 (그 뒤의 물음은 앱의 판정이 막는다) */
const ownHost = (d: string): boolean => !LOOPBACK_DENIED.includes(d) && (net.isIP(d.replace(/^\[|\]$/g, '')) > 0 || appHostNames().includes(d))

export function shapeOf(o: { sandbox?: SandboxPlan | undefined; disallowed: readonly string[]; soon: unknown }): Shape {
  const wall = o.sandbox && (() => {
    const { filesystem: f, network, ...rest } = o.sandbox
    const { deniedDomains, ...conn } = network
    return { deny: [...f.denyWrite.map((p) => `w ${p}`), ...f.denyRead.map((p) => `r ${p}`), ...deniedDomains.filter((d) => !ownHost(d)).map((d) => `n ${d}`)], open: [...f.allowWrite.map((p) => `w ${p}`), ...(f.allowRead ?? []).map((p) => `r ${p}`)], rest: hash([rest, conn]) }
  })()
  const tools = o.disallowed.map((r) => `t ${r}`)
  return { rules: RULES, ...(wall ? { wall: { ...wall, deny: [...wall.deny, ...tools] } } : tools.length ? { wall: { deny: tools, open: [], rest: '' } } : {}), soon: hash(o.soon) }
}

/** 그 칸의 자리가 에이전트를 연 뒤에 생겼나. 새 버전이 막은 것이 아니라 그사이 생긴 파일이다 (무늬는 자리를 볼 수 없어 새 규칙으로 본다) */
function bornAfter(cell: string, at: number): boolean {
  const p = /(\/[^*]*?)(?:\/\*\*)?\)?$/.exec(cell)?.[1]?.replace(/^\/\//, '/')
  const st = p && !cell.includes('[') ? fs.lstatSync(p, { throwIfNoEntry: false }) : undefined
  return !!st && st.birthtimeMs > at
}

/** 새 버전으로 같은 대화를 열면 무엇이 다른가. now = 벽이 좁아졌다(곧 멈추고 새로 연다), soon = 지침 · 도구가 다르다(차례를 마치고 새로 연다) */
export function changeOf(old: Shape, next: Shape, openedAt: number): 'now' | 'soon' | undefined {
  if (old.rules !== next.rules || !old.wall !== !next.wall || old.wall?.rest !== next.wall?.rest) return 'now'
  const had = new Set(old.wall?.deny), opens = new Set(next.wall?.open)
  if (next.wall?.deny.some((d) => !had.has(d) && !bornAfter(d, openedAt))) return 'now'
  if (old.wall?.open.some((d) => !opens.has(d) && fs.existsSync(d.slice(2)))) return 'now'
  return old.soon === next.soon ? undefined : 'soon'
}

/** 새 버전의 벽이 달라 에이전트를 닫고 같은 대화를 새로 연다 (명세 162) */
export const RENEW = new DOMException('Reopening with the new rules', 'AbortError')
