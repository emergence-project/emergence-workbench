import * as agentsAgentConversations from './agents/agent-conversations'
import * as agentsAgentsPickingUpTheWork from './agents/agents-picking-up-the-work'
import * as agentsTerminal from './agents/terminal'
import { mdSection } from './md'
import type { AboutPart } from './types'

const agentsCentralConversation = mdSection('agents/central-conversation')
const agentsBackgroundWork = mdSection('agents/background-work')
const agentsInterruptedCommands = mdSection('agents/interrupted-commands')
const agentsThisConversation = mdSection('agents/this-conversation')
const agentsNoteProofread = mdSection('agents/note-proofread')
const agentsChatAccounts = mdSection('agents/chat-accounts')

// 소개 V2 › 에이전트 기능 (#/about/f-agents, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-agents', title: '에이전트 기능',
  sub: '「에이전트와 함께 일하기」에 속한 기능입니다. 구성요소: 맡기는 대화 · 중앙 대화 · 터미널 · 백그라운드 일 · 대화가 도는 계정.',
  open: [{ label: '에이전트', to: { page: 'agent' } }],
  sections: [agentsAgentConversations.ko, agentsCentralConversation.ko, agentsAgentsPickingUpTheWork.ko, agentsTerminal.ko, agentsBackgroundWork.ko, agentsInterruptedCommands.ko, agentsThisConversation.ko, agentsNoteProofread.ko, agentsChatAccounts.ko],
  left: ['에이전트가 고친 것을 하나씩 확인하고 되돌리는 이력 화면은 아직입니다.'],
}

export const en: AboutPart = {
  id: 'f-agents', title: 'Agent features',
  sub: 'Features that belong to Working with agents. Components: Delegated conversations · Central conversation · Terminal · Background work · Conversation accounts.',
  open: [{ label: 'Agents', to: { page: 'agent' } }],
  sections: [agentsAgentConversations.en, agentsCentralConversation.en, agentsAgentsPickingUpTheWork.en, agentsTerminal.en, agentsBackgroundWork.en, agentsInterruptedCommands.en, agentsThisConversation.en, agentsNoteProofread.en, agentsChatAccounts.en],
  left: ['A history screen to review and undo each change an agent made is not there yet.'],
}
