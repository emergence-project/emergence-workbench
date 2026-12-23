/** 흐름 플러그인의 이름표 (서버 · 화면이 함께 읽는다) */
import type { PluginManifest } from '../manifest.js'

export const FLOW_MANIFEST: PluginManifest = {
  id: 'flow',
  name: { ko: '흐름', en: 'Flow' },
  summary: { ko: '질문 하나 아래에 주장과 그 근거인 시도를 쌓은 옛 기록. 읽기만 합니다', en: 'Older records: one question, the claims under it, and the attempts that ground them. Read-only' },
  version: '0.1.0',
  minApp: '0.1.0',
  stage: 'experiment',
  rule: 'flow',
  installedByDefault: false,
  keeps: ['workbench/problems/'],
  reads: [{ ko: '연구 저장소의 흐름 폴더와 git 이력', en: "The research repository's flow folder and git history" }],
  writes: [],
  about: { part: 'project', anchor: 'flow' },
  contributes: {
    places: [
      { where: 'sidebar-row', label: { ko: '프로젝트 사이드바 › 흐름', en: 'Project sidebar › Flow' } },
    ],
  },
}

// 흐름의 이름표 · 근거 세기 (core problems.ts). 본체 core index.ts는 다시 내보내지 않는다: 흐름 파일만 여기서 가져간다
export * from '../../problems.js'
