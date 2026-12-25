import { topicKey, type KnowledgeTopic, type LibraryInfo } from './api'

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

/** 옛 LaTeX 개념노트인지. 목록에 아직 없는 노트(방금 만든 것)는 Markdown이다 */
export function isTexConcept(library: LibraryInfo | null, id: string): boolean {
  const note = library?.notes.find((n) => n.kind === 'concept' && n.id === id)
  return !!note && note.format !== 'md'
}
