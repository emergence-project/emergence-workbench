/**
 * 프로젝트의 주 대화 (12/15 사용자 결정): 중앙이 앱 관리자라면 주 대화는 그 프로젝트 관리 책임자다.
 * 프로젝트마다 하나, 이름은 프로젝트 이름. 프로젝트를 처음 열 때 앱이 만들고(ensureMain), 첫 지시는 프로젝트 기본 점검이다.
 * 다른 대화를 열거나 대신 답하지 않는다. 저절로 보관하지 않는다(agentCentral.ts tidy). 목록은 「주 대화」 묶음에 고정(AgentChatList.tsx)
 */
import { APP_RID, CENTRAL_RID, type Chat, type NewChatBody } from '@rw/core/contract/agentChats'
import type { ProjectState } from '@rw/core/contract/research'
import { LIVE, wireOf, type Stored } from './agentChatsBase.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** AgentChats가 주 대화 일에 빌려주는 것 */
export interface MainHost {
  chats: Map<string, Stored>
  /** 지금 만드는 중인 프로젝트 (같은 프로젝트를 두 번 열어도 하나만) */
  making: Set<string>
  must(id: string): Stored
  touch(c: Stored): void
  /** 등록한 프로젝트의 이름 (없으면 404) */
  title(rid: string): string
  /** 프로젝트 진행 상태 (등록 설정, 없으면 진행) */
  state(rid: string): ProjectState
  create(b: NewChatBody, prompt: string): Chat
  /** 보관함에 넣기 · 꺼내기 (사용자가 누른 것과 같은 길: 세션 닫기 · 요약) */
  archive(id: string, archived: boolean): Chat
}

/** 주 대화가 처음 받는 말 (화면에 보이는 것) */
const MAIN_TEXT = '이 프로젝트의 주 대화입니다. 프로젝트 기본 점검부터 해 주세요.'
/** 주 대화의 첫 지시 (에이전트에게): 기본 점검. 고치는 것은 보통 대화처럼 허락을 거친다 */
export const MAIN_TASK = [
  'You are this project\'s main conversation: responsible for managing this project, as the central conversation manages the app (setup, basic upkeep, checking how the other conversations of this project are doing).',
  'First run a basic check of the project and report it in Korean:',
  '1. Read the project status (project_status).',
  '2. Check the workbench folder against the repository format: workbench/research.yaml, topics/<topic>/topic.yaml, tasks/, decisions/. List what is missing or broken.',
  '3. Propose fixes, most useful first. Make only the fixes the user approves.',
  'Keep durable facts in the project files (records, to-dos, decisions), not only in this conversation: archiving this conversation must lose nothing.',
  'You do not open, answer for, or change other conversations. Do not decide research directions or topic value; the user does.',
].join('\n')

/** 프로젝트의 주 대화로 정하거나 푼다. 같은 프로젝트의 다른 주 대화는 풀고, 이름은 프로젝트 이름으로 바꾼다 */
export function setMain(h: MainHost, id: string, main: boolean): Chat {
  const c = h.must(id)
  if (main) {
    if (c.rid === APP_RID || c.rid === CENTRAL_RID || c.machine) throw new WorkbenchError(400, t('주 대화는 이 컴퓨터의 프로젝트 대화만 됩니다', 'Only a project conversation on this computer can be the main one'))
    if (c.archived) throw new WorkbenchError(409, t('보관한 대화는 먼저 복원하세요', 'Restore the conversation first'))
    for (const o of h.chats.values()) if (o.id !== c.id && o.rid === c.rid && o.main) { delete o.main; h.touch(o) }
    c.main = true
    const title = h.title(c.rid)
    if (title) { c.title = title.slice(0, 60); delete c.titleBy }
  } else delete c.main
  h.touch(c)
  return wireOf(c)
}

/** 프로젝트를 처음 열 때: 이 컴퓨터에 그 프로젝트의 주 대화가 있으면(보관한 것도) 그대로 둔다. 만든 대화, 이미 있으면 undefined */
export function ensureMain(h: MainHost, rid: string): Chat | undefined {
  if (rid === APP_RID || rid === CENTRAL_RID) throw new WorkbenchError(400, t('주 대화는 프로젝트에만 둡니다', 'Only a project has a main conversation'))
  if ([...h.chats.values()].some((c) => c.rid === rid && c.main && !c.machine) || h.making.has(rid) || h.state(rid) === 'done') return undefined
  const title = h.title(rid)
  h.making.add(rid)
  try { return setMain(h, h.create({ rid, text: MAIN_TEXT, title }, MAIN_TASK).id, true) } finally { h.making.delete(rid) }
}

/** 앱이 프로젝트 완료 때 보관한 주 대화 표시 (대화 파일에만, 화면 줄에는 없다): 진행 · 멈춤으로 되돌리면 이것만 꺼낸다 */
type Shelvable = Stored & { shelved?: boolean }

/**
 * 주 대화는 프로젝트 진행 상태를 따른다 (12/15 사용자 「완결된 프로젝트는 대화도 숨겨져 있어?」): 완료면 보관해 「주 대화」 묶음에서 빼고,
 * 진행 · 멈춤으로 되돌리면 앱이 보관한 것만 꺼낸다(사용자가 손으로 보관한 것은 두고). 도는 중이면 다음 번에. 바꾼 수
 */
export function followState(h: MainHost, rid?: string): number {
  let n = 0
  for (const row of [...h.chats.values()]) {
    if (!row.main || row.machine || (rid !== undefined && row.rid !== rid)) continue
    const done = h.state(row.rid) === 'done', c: Shelvable = h.must(row.id)
    if (done && !c.archived && !LIVE.has(c.state)) { c.shelved = true; h.archive(c.id, true) }
    else if (!done && c.archived && c.shelved) { delete c.shelved; h.archive(c.id, false) }
    else continue
    n++
  }
  return n
}
