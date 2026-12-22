import { aboutDecisions } from '@rw/core'
import { aboutPlaceOf } from './places'
import { TextButton } from '../parts/Button'
import { ABOUT_MD, decisionText } from './md'
import type { AboutPart, AboutSection } from './types'

// 소개 › 참조 › 결정 목록 (#/about/decisions, 12/7 앱 소개 개편 8단계): 모든 .md 절의 결정을 번호를 붙여 한곳에 모은다.
// 손으로 쓰지 않는다: 번호는 날짜 · 절 키 · 절 안 차례로 앱이 센다(aboutDecisions). 절의 결정 칸은 이 번호로 여기를 가리킨다(md.tsx).

const DECISIONS = aboutDecisions(ABOUT_MD)

/** 결정 번호 n이 있는 이 쪽의 절 주소 (달마다 한 절) */
export const decisionMonthId = (date: string) => `d-${date.slice(0, 7)}`

/** 결정이 적힌 절로 가는 링크 (목차의 자리는 그릴 때 찾는다: aboutContent가 이 파일을 모은 뒤 places.ts에 알려 주므로) */
function SectionLink({ sectionKey, lang }: { sectionKey: string; lang: 'ko' | 'en' }) {
  const at = aboutPlaceOf(sectionKey)
  const title = ABOUT_MD.get(sectionKey)?.title[lang] ?? sectionKey
  return at ? <TextButton href={`#/about/${at.part}/${at.anchor}`}>{title}</TextButton> : <>{title}</>
}

function sections(lang: 'ko' | 'en'): AboutSection[] {
  const months = [...new Set(DECISIONS.map((d) => d.date.slice(0, 7)))].sort().reverse()
  return months.map((m) => ({
    id: decisionMonthId(m),
    title: lang === 'ko' ? `${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월` : m,
    items: DECISIONS.filter((d) => d.date.startsWith(m)).map((d) => ({
      text: <span id={`decision-${d.n}`}><b>D{d.n}</b> {decisionText(d[lang])} — <SectionLink sectionKey={d.key} lang={lang} /></span>,
    })),
  }))
}

export const ko: AboutPart = {
  id: 'decisions', title: '결정 목록',
  sub: '소개의 모든 절에 적힌 결정을 날짜 차례로 번호를 붙여 모았습니다. 절의 결정란에 있는 번호가 여기를 가리키고, 줄 끝은 그 절로 갑니다. 최근 달이 위에 있습니다.',
  sections: sections('ko'),
}

export const en: AboutPart = {
  id: 'decisions', title: 'Decision list',
  sub: 'Every decision written in an About section, numbered in date order. The number in a section\'s Decisions field points here, and the end of each line goes back to that section. The latest month is on top.',
  sections: sections('en'),
}
