/**
 * English names for screen parts (data-ui). The stored value stays Korean, because feedback records and
 * jumping back to a part (feedbackJump.ts) match on it; only what the screen shows follows the language.
 * Names not in the table are shown as they are. Table: uiNames.en.json (add a line when a data-ui is added).
 * Parts that left the screen keep their English name in uiNames.old.en.json, so old feedback records still read in English
 * (move the line there when a data-ui is removed; uiNames.test.ts tells you which).
 */
import { lang } from './i18n'
import { parseUiPath } from './feedbackJump'
import table from './uiNames.en.json'
import old from './uiNames.old.en.json'

const EN: Record<string, string> = { ...old, ...table }

/**
 * Names made from content rather than code (About page and section titles, aboutContent.tsx): the Korean title is the
 * part name, the English title is its English name. Names already in the tables win.
 */
export function addUiNames(names: Record<string, string>): void {
  for (const [ko, en] of Object.entries(names)) if (!(ko in EN) && ko !== en) EN[ko] = en
}

/** The About names come with the About text, which is loaded on demand (aboutLazy.ts): the first Korean name missing from the tables asks for it, once */
let unknownSeen = false
let askNames: (() => void) | undefined
export function onUnknownName(ask: () => void): () => void {
  askNames = ask
  if (unknownSeen) ask()
  return () => { askNames = undefined }
}
function enName(name: string): string {
  const en = EN[name]
  if (en === undefined && !unknownSeen && /[가-힣]/.test(name)) { unknownSeen = true; askNames?.() }
  return en ?? name
}

/**
 * Korean names that changed after the part was named (the screen names in docs/names.yaml, formerly the design-system §5 term table, the same old names
 * check-design.mjs blocks in screen text). The stored data-ui keeps the old name; the screen shows the new one,
 * so feedback mode and the feedback list say "레일", not "왼쪽 띠" (10/11 12:37 feedback).
 * 11/30 「머리줄로 통일하자」: the top line of the middle screen is 「머리줄」 too, so the old 「툴바」 · 「도구 막대」 · 「노트 도구 줄」 show as 「머리줄」.
 * Plain 「도구 줄」 is the tool call row of an agent log (WorkLog.tsx), not a header row, and stays.
 * 12/1: the last two parts named 「툴바」 were renamed — 「지식 지도 툴바」 is the action zone of the map header row (「지식 지도 머리줄 행동」),
 * and 「대화 고르기 툴바」 became the left sidebar header row while picking conversations (「대화 고르기 머리줄」). Old records show the new names.
 */
const KO_RENAMED: [RegExp, string][] = [
  [/왼쪽 띠/g, '레일'], [/보조 노트/g, '노트'], [/제목줄/g, '상단바'], [/거르기/g, '필터'], [/형광펜/g, '하이라이트'],
  [/이름표/g, '태그'], [/입력칸/g, '입력란'], [/노트 도구 줄/g, '노트 머리줄'], [/지식 지도 툴바/g, '지식 지도 머리줄 행동'], [/대화 고르기 툴바/g, '대화 고르기 머리줄'], [/도구 막대|툴바/g, '머리줄'], [/탭 줄/g, '탭 바'],
  // 12/7 term rule (about-standard.md 「용어」): a screen part is 「패널」, a place to type is 「입력란」; 「칸」 stays only for table and grid cells and
  // value slots of a file format (주 칸 · 고친 칸 충돌 · 검수 칸 · 제목 칸 …). The stored data-ui keeps 칸, so old feedback still finds the part.
  [/(찾기|적기|고칠 점|의견|보고서 수정|소속) 칸/g, '$1 입력란'], [/두 칸 켜고 끄기/g, '두 패널 켜고 끄기'], [/칸 안 수정 검토/g, '패널 안 수정 검토'],
  [/(이 대화|작업 현황|변경사항|토론 기록|검토|터미널|기록) 칸/g, '$1 패널'], [/위치 칸/g, '위치 경로'], [/할 일 완료 칸/g, '할 일 완료 체크박스'],
  [/(목록에서 제거|적던 글 목록) 칸/g, '$1'], [/작업물 보관 칸/g, '작업물 보관함'], [/프로젝트 고치기 칸/g, '프로젝트 고치기 창'],
  [/맥락 칸/g, '오른쪽 사이드바'], [/왼쪽 칸/g, '왼쪽 패널'], [/오른쪽 칸/g, '오른쪽 패널'], [/작업 칸|지금 칸|다른 칸|옆 칸/g, '패널'], [/다 고침/g, '편집 완료'], [/단추/g, '버튼'],
  // 명세 133 PR 6c: 뜻이 같은 칸은 한 이름 (.agents/forms/field-names.md)
  [/끝낼 조건|종결 조건/g, '완료 조건'], [/남은 문제 · 다음 일/g, '미확인 · 남은 일'], [/남은 문제/g, '미확인'], [/다음 지시/g, '남은 일'], [/하지 말 것/g, '하지 않을 것'], [/보호 경로/g, '잠긴 글'],
  // 12/25 사용자 결정: 사용자가 직접 볼 것은 「확인할 것」 하나로 부른다
  [/(?<!미)확인 항목/g, '확인할 것'],
]
export const koName = (name: string): string => KO_RENAMED.reduce((s, [re, to]) => s.replace(re, to), name)

/** One part name in the screen language */
export const uiName = (name: string): string => (lang === 'ko' ? koName(name) : enName(name))

/** A part path ("홈 › 할 일 “Read paper”") in the screen language. Item names (in “ ”) are user text and stay */
export function uiShown(path: string): string {
  if (!path) return path
  return parseUiPath(path).map((s) => (s.item !== undefined ? `${uiName(s.name)} “${s.item}”` : uiName(s.name))).join(' › ')
}

/**
 * 작업 화면 패널의 부위 이름 (11/23 15:21 피드백): 한 패널이면 「패널」, 두 패널이면 「왼쪽 패널」 · 「오른쪽 패널」.
 * 예전 이름 「왼쪽 칸」 · 「오른쪽 칸」은 사이드바로 보였다. 그 이름이 적힌 옛 피드백도 찾아가기가 중간 칸을 건너뛰어 그대로 찾는다
 */
export const paneName = (i: 0 | 1, two: boolean) => (!two ? '패널' : i === 0 ? '왼쪽 패널' : '오른쪽 패널')
