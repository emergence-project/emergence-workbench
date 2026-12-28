/** 에이전트 제안 플러그인의 이름표 (서버 · 화면이 함께 읽는다, 12/2 사용자 결정) */
import type { PluginManifest } from '../manifest.js'

export const PROPOSALS_MANIFEST: PluginManifest = {
  id: 'proposals',
  name: { ko: '에이전트 제안', en: 'Agent proposals' },
  summary: {
    ko: '에이전트가 일하다 겪은 버그 · 토큰 낭비 · 작업 환경 · 디자인 문제와 필요했던 도구 · 기능을 정해진 양식으로 보고하고, 검수 대화가 모아 걸러 사용자에게 올립니다',
    en: 'Agents report bugs, token waste, work environment and design problems they meet, and tools or features they needed, in a fixed form; a screening conversation filters them before they reach you',
  },
  version: '0.1.0',
  minApp: '0.1.0',
  stage: 'experiment',
  rule: 'agent-proposals',
  installedByDefault: false,
  keeps: ['feedback/reports/', 'feedback/screening/', 'feedback/report-answers/'],
  reads: [{ ko: '피드백 폴더의 보고 · 검수 · 답 파일', en: 'Report, screening and answer files in the feedback folder' }],
  writes: [
    { ko: '피드백 폴더 reports/ · screening/ · report-answers/ (덧붙이기만)', en: 'The feedback folder reports/, screening/, report-answers/ (append only)' },
    { ko: '받은 제안은 피드백 날짜 파일에 항목 하나', en: 'An accepted proposal becomes one item in the feedback day file' },
    { ko: '설정에서 고른 검수 시각마다, 기다리는 보고가 있으면 검수 대화 하나', en: 'One screening conversation at each screening time picked in Settings, when a report waits' },
  ],
  about: { part: 'feedback', anchor: 'proposals' },
}

export * from './reports.js'
export * from './schedule.js'
