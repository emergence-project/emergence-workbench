import { describe, expect, it } from 'vitest'
import { renameSubjects, subjectNames, subjectsYaml } from './library-guides.js'

describe('the subjects card (spec 171)', () => {
  const yaml = subjectsYaml([{ id: 'economy', name: '경제사' }, { id: 'economy/trade', name: '무역: "은"' }, { id: 'sources', name: '사료' }])
  it('shows names by level', () => { expect(subjectNames(yaml)).toBe('경제사\n  무역: "은"\n사료') })
  it('changes names only: ids stay, and adding or removing a line is refused', () => {
    expect(renameSubjects(yaml, '경제\n  무역\n사료\n')).toBe(subjectsYaml([{ id: 'economy', name: '경제' }, { id: 'economy/trade', name: '무역' }, { id: 'sources', name: '사료' }]))
    for (const names of ['경제\n사료', '경제\n  무역\n사료\n새것', '경제\n\n사료']) expect(renameSubjects(yaml, names)).toBeNull()
  })
})
