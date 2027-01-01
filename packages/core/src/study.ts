import { appLinkTarget, type NoteLinkTarget } from './note-links.js'

/** 공부 주제의 종류와 장 상태 (11/10, 라이브러리 study/<id>.yaml). 모음은 책이나 강의 없이 노트와 작업물로 하는 공부다 (명세 175). 화면이 zod 없이 쓰게 계약 밖에 둔다 */
export const STUDY_KINDS = ['책', '강의', '모음'] as const
export const STUDY_STATES = ['아직', '읽는 중', '끝'] as const

/** 주제 설명의 칸 (명세 181). 화면에 보이는 차례 그대로이고, why(계기)는 적은 주제에서만 보인다 */
export const STUDY_ABOUT = ['goal', 'scope', 'out', 'why', 'level', 'how', 'agent'] as const
export type StudyAboutKey = (typeof STUDY_ABOUT)[number]
/** 에이전트가 읽을 이름 */
const ABOUT_EN: Record<StudyAboutKey, string> = { goal: 'Goal', scope: 'Scope', out: 'Out of scope', why: 'Why it started', level: 'What the user already knows', how: 'How the user studies', agent: 'How to help (instructions for you)' }

/** 학습 목표 · 할 일 · 주제 설명의 항목 하나에 적는 글자 수. 코드 블록이나 표가 들어간다 */
export const STUDY_TEXT_MAX = 2000
/** 목록의 항목으로 적을 글: 이어지는 줄(코드 블록 · 표)을 들여써 다음 항목과 섞이지 않게 한다 */
export const studyItemText = (x: string): string => x.replace(/\n(?=[^\n])/g, '\n  ')

/** 주제 설명을 에이전트에게 줄 글로 (명세 181 C11): 이 주제에서 연 대화와 도구 study_chapter가 같은 글을 쓴다. 적은 것이 없으면 빈 글 */
export function studyBrief(b: { title: string; summary?: string; due?: { date: string; name?: string }; about?: Partial<Record<StudyAboutKey, string[]>> }): string {
  const parts = STUDY_ABOUT.flatMap((k) => (b.about?.[k]?.length ? [`${ABOUT_EN[k]}:\n${b.about[k].map((x) => `- ${studyItemText(x)}`).join('\n')}`] : []))
  if (!b.summary && !b.due && !parts.length) return ''
  return [`Study topic: ${b.title}`, ...(b.summary ? [b.summary] : []), ...(b.due ? [`Finish by: ${b.due.date}${b.due.name ? ` (${b.due.name})` : ''}`] : []), ...parts].join('\n')
}

/** 장의 자리: 과목 안에서 몇째 장인지와, 과목이 둘 이상이면 몇째 과목인지 (1부터). 과목은 처음 나온 차례다 */
export interface ChapterPlace { no: number; part?: number }
export function chapterPlace(chapters: readonly { group?: string }[], at: number): ChapterPlace | null {
  const c = chapters[at]
  if (!c) return null
  const key = (x: { group?: string }) => x.group ?? '', names = [...new Set(chapters.map(key))]
  return { no: chapters.slice(0, at + 1).filter((x) => key(x) === key(c)).length, ...(names.length > 1 && { part: names.indexOf(key(c)) + 1 }) }
}

/** 참고 자료의 쓰임 (파일에 적는 값). 사람이 적은 다른 말도 그대로 둔다 */
export const STUDY_MAIN_REF = '주교재'
export const STUDY_REF_USES = [STUDY_MAIN_REF, '목차의 근거', '문제', '보충'] as const

/** 공부 주제가 직접 가진 작업물(라이브러리 study/<주제>/outputs/)의 곳: 작업물 API의 rid 자리에 프로젝트 id 대신 넣는다 (2027-01-01) */
export const studyPlaceOf = (topic: string) => `_study:${topic}`
/** 그 곳이 공부 주제면 주제의 id */
export const studyOfPlace = (rid: string): string | undefined => /^_study:([a-z0-9][a-z0-9-]{0,80})$/.exec(rid)?.[1]

/**
 * 장에 이은 작업물 (명세 181 PR 3): 「읽을 것」의 주소가 앱의 작업물 주소인 항목. 새 칸을 두지 않아 옛 앱에서도 이름과 주소로 남는다.
 * 프로젝트의 것은 #/r/<프로젝트>/outputs/<작업물>, 공부 주제의 것은 #/library/study/<주제>/file/<작업물>이다 (옛 앱은 뒤의 주소로 그 주제를 연다)
 */
export function studyOutputUrl(rid: string, id: string): string {
  const topic = studyOfPlace(rid)
  return topic ? `#/library/study/${topic}/file/${encodeURIComponent(id)}` : `#/r/${encodeURIComponent(rid)}/outputs/${encodeURIComponent(id)}`
}
export function studyOutput(url: string | undefined): { rid: string; id: string } | null {
  const own = /^#\/library\/study\/([a-z0-9][a-z0-9-]{0,80})\/file\/([^/?#]+)$/.exec(url ?? ''), m = own ?? /^#\/r\/([^/?#]+)\/outputs\/([^/?#]+)$/.exec(url ?? '')
  if (!m) return null
  try { return { rid: own ? studyPlaceOf(m[1]!) : decodeURIComponent(m[1]!), id: decodeURIComponent(m[2]!) } } catch { return null }
}

/** 장의 「읽을 것」에 더한 노트 (명세 175 PR 3): 이름과 앱 주소(`{text, url}`)로 적는다. 라이브러리의 개념노트와 프로젝트의 노트만 */
export type StudyNoteTarget = Extract<NoteLinkTarget, { kind: 'concept' | 'note' }>
export function studyNote(url: string | undefined): StudyNoteTarget | null {
  const to = url?.startsWith('#') ? appLinkTarget(url) : undefined
  return to?.kind === 'concept' || to?.kind === 'note' ? to : null
}
