import { mdSection } from './md'
import type { AboutPart } from './types'

const buildingAboutStandard = mdSection('building/about-standard')
const buildingCodeMap = mdSection('building/code-map')
const buildingRepositories = mdSection('building/repositories')
const agentsAgentGuides = mdSection('agents/agent-guides')
const agentsMcpServers = mdSection('agents/mcp-servers')
const referenceNames = mdSection('reference/names')

// 소개 V2 › 참조 (#/about/refs, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'refs', title: '참조',
  sub: '찾아보는 것입니다: 이 소개를 쓰는 법, 코드 지도, 저장소, 에이전트가 받는 지침과 MCP 서버, 이름 사전.',
  sections: [buildingAboutStandard.ko, buildingCodeMap.ko, buildingRepositories.ko, agentsAgentGuides.ko, agentsMcpServers.ko, referenceNames.ko],
}

export const en: AboutPart = {
  id: 'refs', title: 'Reference',
  sub: 'Things to look up: how this About is written, the code map, repositories, the guides agents receive, MCP servers and the name dictionary.',
  sections: [buildingAboutStandard.en, buildingCodeMap.en, buildingRepositories.en, agentsAgentGuides.en, agentsMcpServers.en, referenceNames.en],
}
