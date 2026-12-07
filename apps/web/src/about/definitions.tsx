import { mdSection } from './md'
import type { AboutPart } from './types'

const layoutStructure = mdSection('layout/structure')
const layoutLibrary = mdSection('layout/library')
const layoutProject = mdSection('layout/project')
const layoutCommon = mdSection('layout/common')
const layoutStatus = mdSection('layout/status')
const layoutNetworking = mdSection('layout/networking')
const layoutAgents = mdSection('layout/agents')
const layoutSettings = mdSection('layout/settings')

// 소개 V2 › 정의 (#/about/definitions, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'definitions', title: '앱 구성',
  sub: '앱을 이루는 본체 구성요소마다 그 정의입니다: 무엇이고 왜 있는지, 무엇으로 이루어지는지. 기능은 「기능」 묶음에 구성요소 차례로 있습니다.',
  sections: [layoutStructure.ko, layoutLibrary.ko, layoutProject.ko, layoutCommon.ko, layoutStatus.ko, layoutNetworking.ko, layoutAgents.ko, layoutSettings.ko],
}

export const en: AboutPart = {
  id: 'definitions', title: 'App structure',
  sub: 'The definition of each core component of the app: what it is, why it exists, and what it is made of. Features are in the Features group, in component order.',
  sections: [layoutStructure.en, layoutLibrary.en, layoutProject.en, layoutCommon.en, layoutStatus.en, layoutNetworking.en, layoutAgents.en, layoutSettings.en],
}
