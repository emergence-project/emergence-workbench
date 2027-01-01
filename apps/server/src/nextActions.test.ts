import { expect, it } from 'vitest'
import { splitActions } from './nextActions.js'
import { visibleDraft } from './actionDraft.js'
import { withActions } from './agentPrompts.js'

it('only requests questions on eligible turns', () => {
  expect(withActions('message', true)).toContain('<!--rw-next:')
  expect(withActions('message', false)).toBe('message')
  expect(withActions('/compact', true)).toBe('/compact')
})

it('separates the last line, protects plain text and drops invalid choices', () => {
  const text = 'Here is the answer.'
  const line = '<!--rw-next:["Why?","Why?","/compact?","No","Where?","When?","More?"]-->'
  expect(splitActions(text + '\n' + line + '\n', true)).toEqual({ text, nextActions: ['Why?', 'Where?', 'When?'] })
  expect(splitActions(text + '\n' + line, false)).toEqual({ text })
  expect(splitActions(text + '\n<!--rw-next:broken-->', true)).toEqual({ text })
  expect(splitActions(text + '\n' + line + '\nend', true).text).toContain(line)
  for (let n = 1; n <= line.length; n++) expect(visibleDraft(text + '\n' + line.slice(0, n))).toBe(text)
})

it('keeps one batch of questions separate from optional suggestions, even when disabled', () => {
  const questions = [
    { question: 'When?', options: [{ label: 'Now' }, { label: 'Later' }] },
    { question: 'What?', multiSelect: true, options: [{ label: 'Table' }, { label: 'Note' }] },
  ]
  const line = '<!--rw-questions:' + JSON.stringify({ questions }) + '-->'
  const raw = 'Ready.\n' + line
  expect(splitActions('Example: ' + line, true).text).toBe('Example: ' + line)
  for (const enabled of [false, true]) {
    const reply = splitActions(raw, enabled)
    expect(reply.text).toBe('Ready.')
    expect(reply.questions).toHaveLength(2)
    expect(reply.questions?.[1]?.multi).toBe(true)
    expect(reply.nextActions).toBeUndefined()
  }
  for (let i = 1; i <= line.length; i++) expect(visibleDraft('Ready.\n' + line.slice(0, i))).toBe('Ready.')
  expect(splitActions('Ready.\n<!--rw-questions:bad-->', true)).toEqual({ text: 'Ready.' })
  expect(splitActions('Ready.\n<!--rw-questions:{"questions":[]}-->', true).questions).toBeUndefined()
})

it('keeps the words of questions it cannot draw as a card', () => {
  const many = (n: number) => '<!--rw-questions:' + JSON.stringify({ questions: Array.from({ length: n }, (_, i) => ({ question: `Q${i + 1}?`, options: [{ label: 'Yes' }, { label: 'No' }] })) }) + '-->'
  const four = splitActions('Ready.\n' + many(4), true)
  expect(four.questions).toBeUndefined()
  expect(four.text).toBe(['Ready.', '', ...[1, 2, 3, 4].flatMap((i) => [...(i > 1 ? [''] : []), `Q${i}?`, '- Yes', '- No'])].join('\n'))
  // 끝이 잘렸거나 JSON이 깨진 것도
  expect(splitActions('Ready.\n' + many(1).slice(0, -8), true).text).toContain('Q1?')
})
