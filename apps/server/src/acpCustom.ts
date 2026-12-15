// 사용자가 더한 ACP 에이전트 (12/14 사용자 결정 「에이전트 추가 · 삭제」, 시안 「맡길 에이전트」): 설정 › 에이전트 › 계정과 기기관리의 「맡길 에이전트」 절에서
// 이름 · 실행 명령 · 인자를 넣으면 Codex · Gemini처럼 새 대화 · 단체방 초대 · @부르기 · room_ask에 쓰인다. Zed 편집기의 사용자 정의 에이전트(agent_servers)와 같은 모양이다.
// 목록은 이 컴퓨터의 앱 설정 폴더 acp-agents.json에만 둔다: 실행 파일은 컴퓨터마다 다르고, 실행할 명령이라 다른 기기 · 저장소로 나가지 않게 한다.
// 더하기 · 지우기 · 연결 확인은 사람만 화면에서 한다 (routes/acpAgents.ts가 에이전트를 막는다).
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { AcpCheck, CUSTOM_AGENT_NAME, type AcpAgentAddBody, type AgentKind } from '@rw/core/contract/agentChats'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export type CustomId = `x-${string}`
export interface CustomAcp { id: CustomId; name: string; command: string; args: string[]; checked?: AcpCheck }

/** 이 컴퓨터에서 찾으면 추가 창이 채워 주는 알려진 ACP CLI. Antigravity CLI는 `agy acp`로 ACP를 연다(플래그 --acp가 아닌 하위 명령, 1.5.21에서 확인) */
export const KNOWN_ACP: readonly { name: string; command: string; args: string[] }[] = [
  { name: 'Antigravity', command: 'agy', args: ['acp'] },
]

/** @부르기 · 방에서 이미 쓰는 이름 (기본 제공 셋과 @모두) */
const TAKEN = new Set(['claude', 'codex', 'gemini', 'all', 'everyone'])

const FILE = 'acp-agents.json'
const Entry = z.object({ name: z.string().regex(CUSTOM_AGENT_NAME), command: z.string().min(1), args: z.array(z.string()).catch([]), checked: AcpCheck.optional().catch(undefined) })
const Saved = z.object({ agents: z.array(z.unknown()).catch([]) }).catch({ agents: [] })

const idOf = (name: string): CustomId => `x-${name}`
export const isCustomId = (a: string | undefined): a is CustomId => !!a && /^x-/.test(a)

export function readCustomAcp(configDir: string | undefined): CustomAcp[] {
  if (!configDir) return []
  let raw: unknown
  try { raw = JSON.parse(fs.readFileSync(path.join(configDir, FILE), 'utf8')) } catch { return [] }
  const seen = new Set<string>()
  return Saved.parse(raw).agents.flatMap((x) => {
    const e = Entry.safeParse(x)
    if (!e.success || TAKEN.has(e.data.name.toLowerCase()) || seen.has(e.data.name.toLowerCase())) return []
    seen.add(e.data.name.toLowerCase())
    return [{ id: idOf(e.data.name), name: e.data.name, command: e.data.command, args: e.data.args, ...(e.data.checked && { checked: e.data.checked }) }]
  })
}

function save(configDir: string, list: CustomAcp[]): void {
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(path.join(configDir, FILE), JSON.stringify({ agents: list.map(({ id: _id, ...e }) => e) }, null, 2) + '\n')
}

export function customAcp(configDir: string | undefined, id: AgentKind | string): CustomAcp | undefined {
  return isCustomId(id) ? readCustomAcp(configDir).find((x) => x.id === id) : undefined
}

export function addCustomAcp(configDir: string, b: AcpAgentAddBody): CustomAcp {
  const list = readCustomAcp(configDir)
  const lower = b.name.toLowerCase()
  if (TAKEN.has(lower) || list.some((x) => x.name.toLowerCase() === lower)) throw new WorkbenchError(409, t(`이름 ${b.name}은 이미 씁니다. 다른 이름을 넣어 주세요`, `The name ${b.name} is taken. Use another name`))
  const it: CustomAcp = { id: `x-${b.name}`, name: b.name, command: b.command.trim(), args: b.args.map((a) => a.trim()).filter(Boolean) }
  save(configDir, [...list, it])
  return it
}

export function removeCustomAcp(configDir: string, id: string): void {
  const list = readCustomAcp(configDir)
  if (!list.some((x) => x.id === id)) throw new WorkbenchError(404, t('그 에이전트가 목록에 없습니다', 'That agent is not in the list'))
  save(configDir, list.filter((x) => x.id !== id))
}

export function setCustomChecked(configDir: string, id: string, checked: AcpCheck): void {
  const list = readCustomAcp(configDir)
  if (!list.some((x) => x.id === id)) return
  save(configDir, list.map((x) => (x.id === id ? { ...x, checked } : x)))
}
