/**
 * 앱이 다시 켜져도 사는 대화가 대화 파일에 적어 두는 것과, 새 버전이 에이전트 쪽을 얼마나 바꿨는지의 견줌 (명세 162).
 * 백그라운드 실행기는 agentKeeper.ts, 다시 붙는 차례는 agentChatsRun.ts · agentChatsBase.ts
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import type { ChatMode, ChatWrite } from '@rw/core/contract/agentChats'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { AcpKeep } from './acpKeeper.js'
import type { AgentRunner, RunEvent, RunInput, Turn } from './agentRun.js'
import { appHostNames } from './agentLoopback.js'
import { LOOPBACK_DENIED, type SandboxPlan } from './agentSandbox.js'

/** 대화 파일의 저장 형식이나 연결 규칙이 바뀌어 옛 에이전트를 이어 받을 수 없게 되면 올린다 */
const RULES = 1
/** 다시 붙은 뒤 앱이 갑자기 꺼지는 일이 이만큼 이어지면 그 대화에 다시 붙지 않는다 (RESTART_RESUMES와 같은 수) */
export const KEEP_TRIES = 2
/** 다시 붙은 뒤 이만큼 켜져 있으면 그 대화 때문에 꺼지는 것이 아니라고 본다 */
export const KEEP_STEADY_MS = 60_000

/** 실행기의 메모리에만 있던 것: 아직 읽히지 않은 지시, 허락한 호출이 끝난 뒤 건넬 말, 비용을 셀 기준 세션. acp = Claude가 아닌 에이전트의 것 */
export interface KeepState { sent: { uuid: crypto.UUID; turn: Turn }[]; stamped: boolean; notes: [string, string][]; resumed?: string; acp?: AcpKeep }

/** 에이전트를 연 때의 모양. wall = 막는 자리와 여는 자리, soon = 지침 · 앱 도구 · 에이전트 프로그램 */
export interface Shape { rules: number; wall?: { deny: string[]; open: string[]; rest: string }; soon: string }

/** 대화 파일에 적는 것 (화면에는 보내지 않는다). n = 처리한 백그라운드 실행기의 마지막 줄 */
export interface Keep {
  id: string; n: number
  /** n 다음 줄에서 이미 적은 사건 수 (COUNTED): 한 줄이 글과 결과처럼 여럿이면 그 사이에 꺼질 수 있다 */
  part?: number
  /** 연 때의 설정 · 때 · 모양 */
  key: string; write: ChatWrite; mode: ChatMode; at: string; shape: Shape
  /** 이번 차례: 시작한 때, 고치기 도구로 바꾼 파일, 결과를 기다리는 도구 호출, 넘긴 글과 마지막 글 */
  since: number; touched: string[]; calls?: string[]; given?: string[]; said?: string
  state?: KeepState
  /** 다시 붙은 뒤 앱이 갑자기 꺼진 수 */
  tries?: number
  /** 붙지 못해 기다리기 시작한 때. 붙을 때까지 남겨, 기다리는 중에 앱이 다시 켜지거나 갑자기 꺼져도 그 시간을 한 차례 한도에 세지 않는다 */
  waitFrom?: number
}

const hash = (x: unknown): string => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16)

/** 이 컴퓨터의 주소와 이름은 네트워크가 바뀌면 달라진다: 새 버전이 바꾼 것이 아니라 견주지 않는다 (그 뒤의 물음은 앱의 판정이 막는다) */
const ownHost = (d: string): boolean => !LOOPBACK_DENIED.includes(d) && (net.isIP(d.replace(/^\[|\]$/g, '')) > 0 || appHostNames().includes(d))

/** Codex의 격리(box)는 견줄 칸으로 나뉘지 않는다: 무엇이든 다르면 벽이 달라진 것으로 본다 */
export const acpShape = (o: { box?: unknown; soon: unknown }): Shape => ({ rules: RULES, ...(o.box !== undefined && { wall: { deny: [], open: [], rest: hash(o.box) } }), soon: hash(o.soon) })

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

/** 백그라운드 실행기의 줄 하나를 다 넘겼다는 표시. 바깥에는 그 줄의 마지막 사건에 붙은 n으로 나간다 (numbered) */
export type LineEnd = { type: 'line'; n: number }
/** 대화에 줄을 더하는 사건: 두 번 받으면 두 번 보인다. 나머지는 다시 받아도 같다 */
export const COUNTED: ReadonlySet<RunEvent['type']> = new Set(['text', 'think', 'tool', 'notice', 'compact'])
/** 줄 표시를 그 앞 사건의 n으로 바꾼다: 앱이 그 사건과 줄 번호를 대화 파일에 한 번에 적게 (명세 162) */
export function numbered(run: (input: RunInput) => AsyncIterable<RunEvent | LineEnd>): AgentRunner {
  return async function* (input) {
    if (!input.keeper) { for await (const e of run(input)) if (e.type !== 'line') yield e; return }
    let last: RunEvent | undefined, skip = input.keeper.attach?.part ?? 0
    for await (const e of run(input)) {
      if (skip && e.type !== 'line' && COUNTED.has(e.type)) { skip--; continue } // 앞의 앱이 이미 적었다
      if (e.type !== 'line') { if (last) yield last; last = e; continue }
      if (last) yield { ...last, n: e.n }
      last = undefined
    }
    if (last) yield last
  }
}
/** 앱 도구의 이름과 설명: 새 버전이 바꿨는지 견준다. 다시 붙은 에이전트는 새 목록을 받지 못한다 */
export const toolsOf = (mcp: McpServer): string[] => Object.entries(Object(Reflect.get(mcp, '_registeredTools'))).map(([n, x]) => `${n}: ${String(Reflect.get(Object(x), 'description'))}`)
