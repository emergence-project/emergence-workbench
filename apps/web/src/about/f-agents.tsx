import { mdSection } from './md'
import type { AboutPart } from './types'

const agentsAgentConversations = mdSection('agents/agent-conversations')
const agentsChatInput = mdSection('agents/chat-input')
const agentsChatReplies = mdSection('agents/chat-replies')
const agentsConversationList = mdSection('agents/conversation-list')
const agentsChangesPane = mdSection('agents/changes-pane')
const agentsThisConversation = mdSection('agents/this-conversation')
const agentsRunQueue = mdSection('agents/run-queue')
const agentsAutoCompact = mdSection('agents/auto-compact')
const agentsOtherAgents = mdSection('agents/other-agents')
const agentsCrossReview = mdSection('agents/cross-review')
const agentsOtherComputers = mdSection('agents/other-computers')
const agentsRestartContinue = mdSection('agents/restart-continue')
const agentsInterruptedCommands = mdSection('agents/interrupted-commands')
const agentsMockupsInChat = mdSection('agents/mockups-in-chat')
const agentsNoteProofread = mdSection('agents/note-proofread')
const agentsCentralConversation = mdSection('agents/central-conversation')
const agentsCentralReview = mdSection('agents/central-review')
const agentsCentralMemo = mdSection('agents/central-memo')
const agentsGroupRoom = mdSection('agents/group-room')
const agentsDebate = mdSection('agents/debate')
const agentsPermissionCards = mdSection('agents/permission-cards')
const agentsCommandVerdict = mdSection('agents/command-verdict')
const agentsTerminal = mdSection('agents/terminal')
const agentsBackgroundWork = mdSection('agents/background-work')
const agentsChatAccounts = mdSection('agents/chat-accounts')
const agentsAgentsPickingUpTheWork = mdSection('agents/agents-picking-up-the-work')
const agentsTerminalSessionStatus = mdSection('agents/terminal-session-status')

// 소개 V2 › 에이전트 기능 (#/about/f-agents, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.
// 절은 구성 절(layout/agents)의 구성요소 차례로 둔다.

export const ko: AboutPart = {
  id: 'f-agents', title: '에이전트 기능',
  sub: '「에이전트와 함께 일하기」에 속한 기능입니다. 구성요소: 맡기는 대화 · 중앙 대화 · 권한 · 터미널 · 백그라운드 일 · 대화가 도는 계정 · 앱 밖의 연결.',
  open: [{ label: '에이전트', to: { page: 'agent' } }],
  sections: [agentsAgentConversations.ko, agentsChatInput.ko, agentsChatReplies.ko, agentsConversationList.ko, agentsChangesPane.ko, agentsThisConversation.ko, agentsRunQueue.ko, agentsAutoCompact.ko, agentsOtherAgents.ko, agentsCrossReview.ko, agentsOtherComputers.ko, agentsRestartContinue.ko, agentsInterruptedCommands.ko, agentsMockupsInChat.ko, agentsNoteProofread.ko, agentsCentralConversation.ko, agentsCentralReview.ko, agentsCentralMemo.ko, agentsGroupRoom.ko, agentsDebate.ko, agentsPermissionCards.ko, agentsCommandVerdict.ko, agentsTerminal.ko, agentsBackgroundWork.ko, agentsChatAccounts.ko, agentsAgentsPickingUpTheWork.ko, agentsTerminalSessionStatus.ko],
  left: ['에이전트가 고친 것을 하나씩 확인하고 되돌리는 이력 화면은 아직입니다.'],
}

export const en: AboutPart = {
  id: 'f-agents', title: 'Agent features',
  sub: 'Features that belong to Working with agents. Components: Delegated conversations · Central conversation · Permissions · Terminal · Background work · Conversation accounts · Outside connections.',
  open: [{ label: 'Agents', to: { page: 'agent' } }],
  sections: [agentsAgentConversations.en, agentsChatInput.en, agentsChatReplies.en, agentsConversationList.en, agentsChangesPane.en, agentsThisConversation.en, agentsRunQueue.en, agentsAutoCompact.en, agentsOtherAgents.en, agentsCrossReview.en, agentsOtherComputers.en, agentsRestartContinue.en, agentsInterruptedCommands.en, agentsMockupsInChat.en, agentsNoteProofread.en, agentsCentralConversation.en, agentsCentralReview.en, agentsCentralMemo.en, agentsGroupRoom.en, agentsDebate.en, agentsPermissionCards.en, agentsCommandVerdict.en, agentsTerminal.en, agentsBackgroundWork.en, agentsChatAccounts.en, agentsAgentsPickingUpTheWork.en, agentsTerminalSessionStatus.en],
  left: ['A history screen to review and undo each change an agent made is not there yet.'],
}
