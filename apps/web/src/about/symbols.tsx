import { mdSection } from './md'
import type { AboutPart } from './types'

const colors = mdSection('symbols/colors')
const actions = mdSection('symbols/actions')
const screens = mdSection('symbols/screens')
const marks = mdSection('symbols/marks')
const tags = mdSection('symbols/tags')
const names = mdSection('design/screen-names')

// 소개 › 기호와 의미 (#/about/symbols). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.

export const ko: AboutPart = {
  id: 'symbols', title: '기호와 의미',
  sub: '앱이 쓰는 색 · 기호 · 화면 요소 이름을 한곳에 모았습니다. 같은 기호는 어느 화면에서나 같은 뜻입니다.',
  sections: [colors.ko, actions.ko, screens.ko, marks.ko, tags.ko, names.ko],
}

export const en: AboutPart = {
  id: 'symbols', title: 'Symbols and meanings',
  sub: 'The colors, symbols and screen part names the app uses, in one place. A symbol means the same on every screen.',
  sections: [colors.en, actions.en, screens.en, marks.en, tags.en, names.en],
}
