import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { AgentEditStore } from './agentEditsStore.js'

it('프로젝트마다 정할 제안의 수: 제안과 이미 들어간 바뀐 곳을 하나씩 센다 (개념노트는 프로젝트에 넣지 않는다)', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-edits-')), 'agent-edits.json')
  const at = (name: string) => ({ key: `note:p:${name}`, target: { kind: 'note', rid: 'p', file: `${name}/note.md` } })
  const edited = { ...at('a'), base: 'A\n\nB\n\nC\n', after: 'A2\n\nB\n\nC2\n' }
  fs.writeFileSync(file, JSON.stringify({ pending: [edited, { ...at('old'), base: 'x' }], attempts: [], suggestions: [at('a'), at('b'), at('b'), { key: 'concept:c', target: { kind: 'concept', id: 'c' } }] }))
  // a의 바뀐 곳 둘 + 옛 기록 하나 + 제안 셋
  expect(new AgentEditStore(file).byProject()).toEqual({ p: 6 })
})
