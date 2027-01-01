import type { PluginManifest } from '../manifest.js'

export const DICTATION_MANIFEST: PluginManifest = {
  id: 'dictation', name: { ko: '받아쓰기', en: 'Dictation' },
  summary: { ko: '마이크를 누르면 이 Mac에서 말하는 동안 자막이 이어집니다. 정지하면 커서 자리에 글이 들어갑니다.', en: 'Live captions on this Mac. Stop to insert text at the cursor.' },
  stage: 'experiment', version: '1.0.0', installedByDefault: false, setup: true,
  reads: [{ ko: '직접 시작한 마이크 입력', en: 'Microphone audio you start' }],
  writes: [{ ko: '이 Mac의 인식 엔진과 모델', en: 'Local speech engine and model' }],
  about: { part: 'ext', anchor: 'dictation' },
  contributes: { places: [{ where: 'toolbar-action', label: { ko: '대화 · 댓글 · 메모 · 노트 입력란', en: 'Chat, comments, memos and notes' } }] },
}
