import * as theRepositoryIsInCharge from './agents/the-repository-is-in-charge'
import * as keepingRealResearchSafe from './agents/keeping-real-research-safe'
import * as agentsPickingUpTheWork from './agents/agents-picking-up-the-work'
import * as howAgentsFixTheApp from './agents/how-agents-fix-the-app'
import * as agentConversations from './agents/agent-conversations'
import * as terminal from './agents/terminal'
import { mdSection } from './md'
import type { AboutPart } from './types'

const commandSandbox = mdSection('agents/command-sandbox')
const backgroundWork = mdSection('agents/background-work')
const thisConversation = mdSection('agents/this-conversation')
const interruptedCommands = mdSection('agents/interrupted-commands')
const trustNarrowing = mdSection('agents/trust-narrowing')
const centralConversation = mdSection('agents/central-conversation')
const centralRules = mdSection('agents/central-rules')
const noteProofread = mdSection('agents/note-proofread')
const chatAccounts = mdSection('agents/chat-accounts')
const mcpServers = mdSection('agents/mcp-servers')
const agentGuides = mdSection('agents/agent-guides')

// 소개 › 에이전트와 안전 (#/about/agents). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.

export const ko: AboutPart = {
  id: 'agents', title: '에이전트와 안전',
  sub: '이 앱은 각 저장소의 파일을 그대로 읽고 고치며, 코딩 에이전트와 같은 파일을 씁니다. 가장 먼저 지키는 것은 원고를 잃지 않는 것입니다.',
  open: [{ label: '에이전트', to: { page: 'agent' } }],
  sections: [theRepositoryIsInCharge.ko, keepingRealResearchSafe.ko, agentsPickingUpTheWork.ko, howAgentsFixTheApp.ko, agentConversations.ko, agentGuides.ko, commandSandbox.ko, chatAccounts.ko, mcpServers.ko, noteProofread.ko, centralConversation.ko, centralRules.ko, trustNarrowing.ko, interruptedCommands.ko, thisConversation.ko, backgroundWork.ko, terminal.ko],
  left: ['에이전트가 고친 것을 하나씩 확인하고 되돌리는 이력 화면은 아직입니다.'],
}

export const en: AboutPart = {
  id: 'agents', title: 'Agents and safety',
  sub: 'This app reads and edits each repository\'s files directly, and works on the same files as coding agents. The first thing it protects is never losing a manuscript.',
  open: [{ label: 'Agents', to: { page: 'agent' } }],
  sections: [theRepositoryIsInCharge.en, keepingRealResearchSafe.en, agentsPickingUpTheWork.en, howAgentsFixTheApp.en, agentConversations.en, agentGuides.en, commandSandbox.en, chatAccounts.en, mcpServers.en, noteProofread.en, centralConversation.en, centralRules.en, trustNarrowing.en, interruptedCommands.en, thisConversation.en, backgroundWork.en, terminal.en],
  left: ['A history screen to review and undo each change an agent made is not there yet.'],
}
