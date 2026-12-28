import { topicKey, type KnowledgeTopic, type LibraryInfo, type NoteRow } from './api'
import type { Tab } from './workspaceTabs'

type Notes = LibraryInfo['notes']

/**
 * 지식 주소의 topic이 가리키는 주제: 개념노트의 id, 주제 key, 그다음 이름.
 * 이름이 같은 노트가 둘이면 주제 하나에 먼저 것만 담긴다. id로 연 것이 담기지 못한 노트면 그 노트로 바꿔 준다: 다른 노트를 열어 고치지 않게
 */
export function topicOf(topic: string, topics: KnowledgeTopic[], notes: Notes): KnowledgeTopic | undefined {
  const own = topics.find((t) => t.concept?.id === topic)
  if (own) return own
  const named = topics.find((t) => t.key === topic) ?? topics.find((t) => t.names.includes(topicKey(topic)))
  const note = named?.concept && notes.find((n) => n.kind === 'concept' && n.id === topic)
  return note && named?.concept ? { ...named, concept: { ...named.concept, id: note.id, format: note.format } } : named
}

/** 주제를 여는 주소: 노트가 있으면 그 id. 주제 key로 열면, 이름이 바뀌어 id만 그 key와 같은 다른 노트가 열린다 */
export const topicAddress = (t: KnowledgeTopic): string => t.concept?.id ?? t.key

/**
 * 이 탭이 링크 · 인용한 논문 칸이 있는 노트인가: Markdown으로 쓴 연구노트 · 계산 노트 · 개념노트 · 문헌노트 (12/28 사용자 결정).
 * 사이드바(appRightPane.tsx)와, 사이드바가 닫혀 있을 때의 레일(App.tsx)이 함께 본다
 */
export function hasNoteViews(t: Tab | undefined, { notes, library }: { notes: readonly Pick<NoteRow, 'file'>[]; library: LibraryInfo | null }): boolean {
  if (t?.k === 'part') return t.file.endsWith('.md') && notes.some((n) => n.file === t.file)
  if (t?.k !== 'concept' && t?.k !== 'paper') return false
  return library?.notes.some((n) => n.kind === t.k && n.id === t.id && n.format === 'md') ?? false
}

/** 옛 LaTeX 개념노트인지. 목록에 아직 없는 노트(방금 만든 것)는 Markdown이다 */
export function isTexConcept(library: LibraryInfo | null, id: string): boolean {
  const note = library?.notes.find((n) => n.kind === 'concept' && n.id === id)
  return !!note && note.format !== 'md'
}
