import { expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import type { AgentChatsDeps, Stored } from './agentChatsStored.js'
import { projectExchanges, projectHandoff } from './projectHandoff.js'

const user = { kind: 'user', at: '1', text: 'Compare two conditions' } as const
const reply = { kind: 'text', at: '2', text: 'Try the same room.' } as const
const body = { id: 'c', title: 'Reading', summary: '' }

it('selects only recent human-led exchanges without attachments, background output or suggestions', () => {
  const items: ChatItem[] = [
    { ...user, imageNames: ['hidden.png'] }, { ...reply, nextActions: ['More?'] },
    { ...user, auto: true }, { ...reply, text: 'private' },
    { ...user, relayed: true }, { ...user, queued: true }, { ...reply, sub: true },
  ]
  expect(projectExchanges(items)).toEqual([{ user: user.text, reply: reply.text }])
  expect(projectExchanges(Array.from({ length: 20 }, (_, i) => ({ ...user, text: String(i) }))).at(0)?.user).toBe('8')
})

it('asks the selected Central agent once in read-only mode without continuing its transcript', async () => {
  const c = { items: [user, reply], agent: 'codex', model: 'default', effort: 'medium' } as Stored
  const calls: string[] = []
  const run: AgentChatsDeps['runner'] = async function* (input) {
    expect(input.write).toBe('read')
    expect(input.sessionId).toBeUndefined()
    calls.push(input.prompt)
    yield { type: 'text', text: '  Compare two conditions.  ' }
    yield { type: 'result', ok: true }
  }
  const deps = { others: { codex: run } } as AgentChatsDeps
  expect(await projectHandoff(deps, c, body)).toEqual({ text: 'Compare two conditions.' })
  expect(calls).toHaveLength(1)
  expect(calls[0]).toContain(user.text)
  expect(c.items).toEqual([user, reply])
  await expect(projectHandoff({} as AgentChatsDeps, c, body)).rejects.toThrow()
  expect(await projectHandoff(deps, { ...c, items: [] }, body)).toEqual({ text: '' })
  expect(calls).toHaveLength(1)
})
