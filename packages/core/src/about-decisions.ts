import { aboutDecisionParts, type AboutDecisionNote, type AboutLine, type AboutMd } from './about-md.js'

/** 번호를 붙인 결정 한 줄 (aboutDecisions) */
export interface AboutDecision {
  /** 1부터 */
  n: number
  /** 결정이 적힌 절 "<쪽>/<절>" */
  key: string
  /** 그 절의 결정 칸 안 차례 (0부터) */
  index: number
  /** 결정한 날 YYYY-MM-DD */
  date: string
  /** 첫 줄 그대로 (aboutDecisionParts로 문장과 날짜를 나눈다) */
  ko: AboutLine
  en: AboutLine
  /** 아래 줄 (까닭 · 다시 볼 때 · 출처 · 바꾼 것) */
  notes: { ko: AboutDecisionNote[]; en: AboutDecisionNote[] }
}

/**
 * 모든 .md 절의 결정을 번호를 붙인 한 목록으로 (12/7 앱 소개 개편 8단계). 날짜 · 절 키 · 절 안 차례로 세워 1부터 센다.
 * 날짜가 없는 줄(「정한 것이 아직 없습니다」 같은 자리 채움)은 세지 않는다. 새 결정은 대개 오늘 날짜라 끝에 붙어 번호가 거의 바뀌지 않는다.
 * 옮긴 절은 처음 키(was의 첫째)로 세워, 파일을 옮겨도 번호가 그대로다 (명세 133)
 */
export function aboutDecisions(sections: ReadonlyMap<string, AboutMd>): AboutDecision[] {
  const out: Omit<AboutDecision, 'n'>[] = []
  const first = (key: string) => sections.get(key)?.was[0] ?? key
  for (const [key, m] of sections) {
    m.ko.decisions.forEach((ko, index) => {
      const date = aboutDecisionParts(ko).date
      if (date) out.push({ key, index, date, ko, en: m.en.decisions[index] ?? ko, notes: { ko: m.ko.decisionNotes[index] ?? [], en: m.en.decisionNotes[index] ?? m.ko.decisionNotes[index] ?? [] } })
    })
  }
  return out
    .sort((a, b) => a.date.localeCompare(b.date) || first(a.key).localeCompare(first(b.key)) || a.key.localeCompare(b.key) || a.index - b.index)
    .map((d, i) => ({ n: i + 1, ...d }))
}
