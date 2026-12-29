import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { AgentEditStore } from './agentEditsStore.js'

it('프로젝트마다 검토할 노트의 수: 바뀐 곳과 제안이 한 노트에 여럿이어도 하나다 (개념노트는 프로젝트에 넣지 않는다)', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-edits-')), 'agent-edits.json')
  const at = (name: string) => ({ key: `note:p:${name}`, target: { kind: 'note', rid: 'p', file: `${name}/note.md` } })
  const edited = { ...at('a'), base: 'A\n\nB\n\nC\n', after: 'A2\n\nB\n\nC2\n' }
  const same = { ...at('same'), base: 'A\n', after: 'A\n' }
  fs.writeFileSync(file, JSON.stringify({ pending: [edited, { ...at('old'), base: 'x' }, same], attempts: [at('b'), at('tried')], suggestions: [at('a'), at('b'), at('b'), { key: 'concept:c', target: { kind: 'concept', id: 'c' } }] }))
  // a(바뀐 곳 둘과 제안) · old(after가 없는 옛 기록) · b(제안 둘과 옛 시도) · tried(옛 시도). 바뀐 곳이 남지 않은 same은 세지 않는다
  expect(new AgentEditStore(file).byProject()).toEqual({ p: 4 })
})

it('바뀐 곳이 61 · 43 · 35 · 33 · 9인 노트 다섯은 5다 (제안마다 세면 181)', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-edits-')), 'agent-edits.json')
  const text = (n: number, tail: string) => Array.from({ length: n }, (_, i) => `P${i}${tail}\n`).join('\n')
  const pending = [61, 43, 35, 33, 9].map((n) => ({ key: `note:p:n${n}`, target: { kind: 'note', rid: 'p', file: `n${n}/note.md` }, base: text(n, ''), after: text(n, ' new') }))
  fs.writeFileSync(file, JSON.stringify({ pending, attempts: [], suggestions: [] }))
  expect(new AgentEditStore(file).byProject()).toEqual({ p: 5 })
})
