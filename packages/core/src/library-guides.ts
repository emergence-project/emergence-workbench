/**
 * 라이브러리 대화가 지침 제안 카드로 제안하는 라이브러리의 글 셋 (명세 171): 첫 분류, 개념노트 규칙(README.md의 concepts 절), 새 노트의 틀.
 * 카드의 파일 이름은 라이브러리 기준 경로다. 서버(libraryGuides.ts)와 화면(AgentGuideCard.tsx)이 함께 쓴다
 */
import { CONCEPT_TEMPLATE_FILE } from './concept-template.js'

export const SUBJECTS_FILE = 'subjects.yaml'
export const LIBRARY_GUIDES = [
  { file: SUBJECTS_FILE, ko: '라이브러리 분류', en: 'Library subjects', askKo: '이 분류로 시작할까요?', askEn: 'Start with these subjects?' },
  { file: 'README.md', ko: '개념노트 규칙', en: 'Concept note rules', askKo: '개념노트 규칙을 바꿀까요?', askEn: 'Change the concept note rules?' },
  { file: CONCEPT_TEMPLATE_FILE, ko: '새 노트의 틀', en: 'Template for new notes', askKo: '새 노트의 틀을 이렇게 할까요?', askEn: 'Use this template for new notes?' },
] as const
export const libraryGuideOf = (file: string) => LIBRARY_GUIDES.find((g) => g.file === file)

/** 분류를 카드에 담는 글: 한 분류가 두 줄이다. 이름은 JSON 글자열이라 yaml로도 그대로 읽힌다 */
export const subjectsYaml = (items: readonly { id: string; name: string }[]): string => items.map((s) => `${s.id}:\n  name: ${JSON.stringify(s.name)}\n`).join('')

const ENTRY = /^(\S+):\n {2}name: (".*")$/gm
/** subjectsYaml이 쓴 글의 분류들 */
function entriesOf(yaml: string): { id: string; name: string }[] {
  return [...yaml.matchAll(ENTRY)].flatMap((m) => {
    try { const name: unknown = JSON.parse(m[2]!); return typeof name === 'string' ? [{ id: m[1]!, name }] : [] } catch { return [] }
  })
}

/** 카드에 보일 글: 분류의 이름을 한 줄에 하나씩, 단계만큼 들여 쓴다 */
export const subjectNames = (yaml: string): string => entriesOf(yaml).map((s) => `${'  '.repeat(s.id.split('/').length - 1)}${s.name}`).join('\n')

/** 사용자가 고친 이름(subjectNames와 같은 줄)을 넣은 글. 줄의 수가 다르거나 빈 이름이 있으면 null: 카드에서는 이름만 고친다 */
export function renameSubjects(yaml: string, names: string): string | null {
  const items = entriesOf(yaml), lines = names.replace(/\s+$/, '').split('\n').map((l) => l.trim())
  if (lines.length !== items.length || lines.some((l) => !l)) return null
  return subjectsYaml(items.map((s, i) => ({ id: s.id, name: lines[i]! })))
}
