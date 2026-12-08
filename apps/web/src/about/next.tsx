import { mdSection } from './md'
import type { AboutPart } from './types'

const direction = mdSection('next/direction')
const notYet = mdSection('next/not-yet')
const longTerm = mdSection('next/long-term')
const waiting = mdSection('next/waiting')

// 소개 › 앞으로 (#/about/next). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.

export const ko: AboutPart = {
  id: 'next', title: '앞으로', sub: '이 앱이 가려는 방향, 아직 없는 기능, 사용자의 답을 기다리는 것입니다.',
  sections: [direction.ko, notYet.ko, longTerm.ko, waiting.ko],
}

export const en: AboutPart = {
  id: 'next', title: 'What comes next', sub: 'Where this app is headed, features not there yet, and what is waiting for the user\'s answer.',
  sections: [direction.en, notYet.en, longTerm.en, waiting.en],
}
