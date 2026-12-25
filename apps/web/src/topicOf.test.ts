import { describe, expect, it } from 'vitest'
import { topicKey, type KnowledgeTopic, type LibraryInfo } from './api'
import { isTexConcept, topicAddress, topicOf } from './topicOf'

const topic = (title: string, id: string | null, names = [title]): KnowledgeTopic => ({
  key: topicKey(title), title, subject: '', status: 'draft', papers: [], uses: [], links: [], linkedBy: [], names: names.map(topicKey), ...(id && { concept: { id, status: 'draft', empty: false, format: 'md' as const } }),
})
const note = (id: string, format?: 'md'): LibraryInfo['notes'][number] => ({ kind: 'concept', id, title: id, status: 'draft', empty: false, mtime: 0, hash: 'h', ...(format && { format }) })

describe('the editor of a concept note', () => {
  it('is the LaTeX one for a listed old note only', () => {
    const library: LibraryInfo = { path: '/l', study: null, preambles: [], usedBy: {}, notes: [note('planar-graph', 'md'), note('kempe-chain')] }
    expect(['kempe-chain', 'planar-graph', 'just made'].map((id) => isTexConcept(library, id))).toEqual([true, false, false])
    expect(isTexConcept(null, 'kempe-chain')).toBe(false)
  })
})

describe('the note that a knowledge address opens', () => {
  const topics = [topic('graph coloring', 'concepts/Graph coloring', ['graph coloring', 'proper coloring']), topic('euler', null)]
  it('opens the note with that id even when another note has the same name', () => {
    const notes = [note('concepts/Graph coloring', 'md'), note('graph-coloring')]
    expect(topicOf('graph-coloring', topics, notes)?.concept).toMatchObject({ id: 'graph-coloring', format: undefined })
    expect(topicOf('concepts/Graph coloring', topics, notes)?.concept?.id).toBe('concepts/Graph coloring')
  })
  it('opens the note of a topic by its id, since another note can have the topic key as its id', () => {
    const euler = topic('Euler', 'concepts/Euler 2'), renamed = topic('Euler characteristic', 'euler')
    expect(topicOf(topicAddress(euler), [euler, renamed], [])).toBe(euler)
    expect(topicAddress(topic('euler', null))).toBe('euler')
  })
  it('finds a topic by its key, then by a name', () => {
    expect(topicOf('euler', topics, [])?.key).toBe('euler')
    expect(topicOf('Proper  coloring', topics, [])?.concept?.id).toBe('concepts/Graph coloring')
    expect(topicOf('nothing', topics, [])).toBeUndefined()
  })
})
