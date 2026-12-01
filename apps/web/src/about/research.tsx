import * as experiments from './research/experiments'
import type { AboutPart } from './types'

// 소개 › 실험 (#/about/research, 2026-11-27 사용자 결정 "추천대로"). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다.
// 12/1 사용자 결정: 쪽 이름 「연구 중인 기능과 실험」 → 「실험」(연구 작업대에서 「연구」가 겹치고, 해 보고 안 좋으면 되돌릴 것들이라).
// 주소(research) · 파일 이름 · data-ui는 그대로 둔다: ui가 옛 이름이라 피드백 기록과 확인 기록이 이어진다.

export const ko: AboutPart = {
  id: 'research', title: '실험', ui: '연구 중인 기능과 실험',
  sub: '해 보는 중인 기능입니다. 써 보고 좋으면 남기고, 효과가 없으면 이유를 적고 되돌립니다.',
  sections: [experiments.ko],
}

export const en: AboutPart = {
  id: 'research', title: 'Experiments',
  sub: 'Features being tried out. Kept if they help; otherwise reverted with the reason written down.',
  sections: [experiments.en],
}
