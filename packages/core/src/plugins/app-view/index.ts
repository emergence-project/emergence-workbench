import type { PluginManifest } from '../manifest.js'

/** 앱 화면 보기의 이름표 (서버 · 화면이 함께 읽는다, 2027-01-01 사용자 결정): 에이전트가 도는 앱의 화면을 보기 전용으로 본다 */
export const APP_VIEW_MANIFEST: PluginManifest = {
  id: 'app-view', name: { ko: '앱 화면 보기', en: 'App view' },
  summary: {
    ko: '에이전트가 지금 도는 앱의 화면을 그림으로 봅니다. 앱이 보이지 않는 크롬을 따로 띄워 읽기만 하므로, 내 화면은 움직이지 않고 저장 · 승인 · 삭제는 되지 않습니다. 저장까지 눌러 볼 일은 예시 자료만 든 임시 앱에서 합니다.',
    en: 'Agents see the screens of the running app as pictures. The app opens a separate hidden Chrome that can only read: your own window does not move, and nothing is saved, approved or deleted. To try saving, they use a temporary app that holds only example data.',
  },
  risks: [{ ko: '그림에는 실제 연구 화면이 담기고, 그 대화의 AI 회사로 보내집니다.', en: 'The pictures show your real research screens and go to the AI company of that conversation.' }],
  stage: 'experiment', version: '0.1.0', installedByDefault: false,
  reads: [{ ko: '앱의 화면 (계정 · 열쇠 · 폰 연결 · 터미널은 빼고)', en: 'App screens, except accounts, keys, phone links and terminals' }],
  about: { part: 'ext', anchor: 'app-view' },
}
