import { describe, expect, it } from 'vitest'
import { withAppNotes } from './appNotes'

const group = (by: string[]) => withAppNotes(by, (x) => x.startsWith('app'), (x) => x.startsWith('agent')).map((x) => [x.item, ...x.notes])

describe('withAppNotes', () => {
  it('puts the lines of the app into the agent answer above them', () => {
    expect(group(['agent1', 'app1', 'app2', 'me', 'agent2', 'app3'])).toEqual([['agent1', 'app1', 'app2'], ['me'], ['agent2', 'app3']])
  })
  it('keeps a line of the app on its own when no agent answer is right above', () => {
    expect(group(['app1', 'me', 'app2'])).toEqual([['app1'], ['me'], ['app2']])
  })
})
