// 이어진 문단을 지우는 제안과, 같은 절에 똑같은 문단이 여럿일 때의 제안 (1/2 피드백 「수정 검토 › 제안 › 승인」)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agentWrite, AgentEditStore, readTarget, type EditTarget, type TargetIo } from './agentEdits.js'
import { decideSuggestion, holdHumanEdits, listSuggestions } from './agentSuggest.js'

describe('사용자의 이어진 문단을 지우자는 고침', () => {
  const text = '# N\n\nA.\n\nB.\n\nC.\n'
  it.each([
    ['둘을 지움', '# N\n\nC.\n', ['A.', 'B.'], [['A.', ''], ['B.', '']]],
    ['하나를 지우고 바로 뒤를 고침', '# N\n\nB, longer than before.\n\nC.\n', ['A.', 'B.', 'C.', '# N'], undefined],
    ['셋을 지움', '# N\n', ['A.', 'B.', 'C.'], [['A.', ''], ['B.', ''], ['C.', '']]],
  ])('%s: 파일의 글은 차례까지 그대로다', (_name, next, mine, held) => {
    const r = holdHumanEdits(text, next, new Set(mine))
    expect(r.applied).toBe(text)
    if (held) expect(r.held.map((h) => [h.before, h.after])).toEqual(held)
  })
})

describe('같은 절에 똑같은 문단이 둘 있는 노트의 제안', () => {
  const target: EditTarget = { kind: 'concept', id: 'twin' }
  const BODY = '# T\n\nFirst.\n\nFigure.\n\nSecond.\n\nFigure.\n\nEnd.\n'
  let dir: string, io: TargetIo, store: AgentEditStore
  const file = () => path.join(dir, 'concepts/twin.md')
  const put = (body: string) => fs.writeFileSync(file(), `---\ntitle: T\n---\n${body}`)
  const body = () => fs.readFileSync(file(), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').trimStart()
  /** 주인을 모르는 노트로 쓴다: 있던 문단은 모두 사용자의 것이다 */
  const write = (old: string, next: string, chat = 'c1') => agentWrite(io, store, { target, baseHash: readTarget(io, target).hash, edits: [{ old, new: next }], agent: 'claude', chat, mine: null })
  const take = (i: number, yes = true) => decideSuggestion(io, store, listSuggestions(store)[i]!.id, yes)

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-twin-'))
    fs.mkdirSync(path.join(dir, 'concepts'))
    put(BODY)
    io = { lib: dir, wbOf: () => { throw new Error('개념노트는 연구 저장소를 쓰지 않는다') } }
    store = new AgentEditStore(path.join(dir, 'edits.json'))
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('문단과 둘째 것을 지우자고 하면 파일은 그대로이고, 어느 차례로 승인해도 그 자리의 것이 지워진다', () => {
    for (const order of [[0, 0], [1, 0]]) {
      put(BODY)
      expect(write('Second.\n\nFigure.\n\n', '')).toMatchObject({ suggested: 2 })
      expect(body()).toBe(BODY)
      take(order[0]!)
      if (order[0]) expect(body()).toBe('# T\n\nFirst.\n\nFigure.\n\nSecond.\n\nEnd.\n')
      take(order[1]!)
      expect(body()).toBe('# T\n\nFirst.\n\nFigure.\n\nEnd.\n')
      expect(listSuggestions(store)).toEqual([])
    }
  })
  it('똑같은 둘에 저마다 온 제안은 서로 갈음하지 않고, 하나를 승인한 뒤에도 남은 것은 제자리에 들어간다', () => {
    write('First.\n\nFigure.', 'First.\n\nFigure one.')
    write('Second.\n\nFigure.', 'Second.\n\nFigure two.')
    expect(listSuggestions(store)).toHaveLength(2)
    take(0)
    take(0)
    expect(body()).toBe('# T\n\nFirst.\n\nFigure one.\n\nSecond.\n\nFigure two.\n\nEnd.\n')
  })
  it('같은 자리에 다시 온 제안은 같은 카드에서 갈음한다', () => {
    write('Second.\n\nFigure.', 'Second.\n\nFigure two.')
    const id = listSuggestions(store)[0]!.id
    write('Second.\n\nFigure.', 'Second.\n\nFigure three.')
    expect(listSuggestions(store)).toMatchObject([{ id, after: 'Figure three.' }])
  })
  it('사용자가 그사이 하나를 지웠으면 남은 하나를 지우지 않고 409로 알린다', () => {
    write('Second.\n\nFigure.\n\n', 'Second.\n\n')
    const left = '# T\n\nFirst.\n\nFigure.\n\nSecond.\n\nEnd.\n'
    put(left)
    expect(() => take(0)).toThrow(expect.objectContaining({ status: 409 }))
    expect(body()).toBe(left)
  })
})
