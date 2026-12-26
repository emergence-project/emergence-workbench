import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { AgentEditStore } from './agentEditsStore.js'

it('프로젝트마다 정할 노트 수: 제안만 있는 노트도 세고, 한 노트에 여럿이면 하나다', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-edits-')), 'agent-edits.json')
  const at = (name: string) => ({ key: `note:p:${name}`, target: { kind: 'note', rid: 'p', file: `${name}/note.md` } })
  fs.writeFileSync(file, JSON.stringify({ pending: [at('a')], attempts: [], suggestions: [at('a'), at('b'), at('b'), { key: 'concept:c', target: { kind: 'concept', id: 'c' } }] }))
  expect(new AgentEditStore(file).byProject()).toEqual({ p: 2 })
})
