// 바뀐 지침을 알리는 글 (1/2 피드백). 진짜 Claude Code로 이어 여는 시험은 agentToolsRenewed.test.ts에 있다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { TITLE_BRIEF } from './agentChatTitle.js'
import { guideNotes, knownGuide } from './agentGuideRenewed.js'
import { NOTE_MAX } from './agentToolsRenewed.js'

const snapshot = (guide: string) => ({ type: 'attachment', attachment: { type: 'prompt_snapshot', systemPrompt: ['claude code', guide] } })
const noted = (content: string[]) => ({ type: 'attachment', attachment: { type: 'hook_additional_context', content } })
const known = (...rows: unknown[]) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gn-')), 's.jsonl'); fs.writeFileSync(f, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`); return knownGuide(f) }

it('빠진 제목 짓기 안내와 글자 꼴만 다른 줄은 바뀐 것으로 세지 않는다', async () => {
  expect(guideNotes(await known(snapshot(`a ...\nb\n${TITLE_BRIEF}`)), 'a …\n\nb')).toEqual([])
})

it('또 바뀌면 처음 지침과 견준 글로 갈음하고, 같은 지침을 다시 적은 줄은 알린 것을 지우지 않는다', async () => {
  const first = guideNotes(await known(snapshot('a\nb')), 'a\nc')
  const rows = [snapshot('a\nb'), noted(first), snapshot('a\nb')]
  expect(guideNotes(await known(...rows), 'a\nc')).toEqual([])
  const next = guideNotes(await known(...rows), 'a\nd').join()
  expect(next).toContain('replaces any earlier note')
  expect([/^d$/m.test(next), /^- b$/m.test(next), /^(- )?c$/m.test(next)]).toEqual([true, true, false])
})

const AGAIN = 'again the ones in your system prompt'
it('줄이 다른 절로 옮겨지면 옛 절과 새 절을 함께 알린다 (이름이 같은 절이 둘이어도)', async () => {
  const text = (a: string, b: string) => `## A\n### Rules\na1${a}\n## B\n### Rules\nb1${b}`
  const k = await known(snapshot(text('\nmoved', '')))
  const note = guideNotes(k, text('', '\nmoved')).join()
  expect(note).toContain('## B › ### Rules\nmoved')
  expect(note).toContain('## A › ### Rules\n- moved')
  expect(note).not.toContain(AGAIN)
  expect(note).not.toMatch(/^(- )?[ab]1$/m)
})

it('두 절에 있던 같은 줄이 한 절에서만 빠지면 그 절의 것만 빠졌다고 알린다', async () => {
  const note = guideNotes(await known(snapshot('## A\na1\nsame\n## B\nb1\nsame')), '## A\na1\nsame\n## B\nb1').join()
  expect(note).toContain('## B\n- same')
  expect([note.includes('## A'), note.includes('New, reworded'), note.includes(AGAIN)]).toEqual([false, false, false])
})

it('차례만 바뀐 것은 알리지 않는다', async () => {
  expect(guideNotes(await known(snapshot('## A\na1\na2\n## B\nb1')), '## B\nb1\n## A\na2\na1')).toEqual([])
})

it('처음 지침으로 돌아왔을 때만 다시 같다고 알리고, 그 뒤에는 알리지 않는다', async () => {
  const rows = [snapshot('## A\na1\n## B\nb1')]
  const changed = guideNotes(await known(...rows), '## A\n## B\nb1\na1')
  expect(changed.join()).not.toContain(AGAIN)
  const back = guideNotes(await known(...rows, noted(changed)), '## A\na1\n## B\nb1')
  expect([back.length, back.join().includes(AGAIN)]).toEqual([1, true])
  expect(guideNotes(await known(...rows, noted(changed), noted(back)), '## A\na1\n## B\nb1')).toEqual([])
})

it('기록이 없거나, 요약했거나, 하위 에이전트의 것뿐이면 알리지 않는다', async () => {
  for (const rows of [[], [snapshot('a'), { type: 'system', subtype: 'compact_boundary' }], [{ ...snapshot('a'), isSidechain: true }]]) expect(guideNotes(await known(...rows), 'b')).toEqual([])
})

it('조각마다 상한을 넘지 않고, 다 담지 못하면 그렇다고 적는다', async () => {
  const notes = guideNotes(await known(snapshot('a')), `${'x'.repeat(30_000)}\n${'y'.repeat(60_000)}`)
  expect(Math.max(...notes.map((n) => n.length))).toBeLessThanOrEqual(NOTE_MAX)
  expect(notes.at(-1)).toContain('The rest did not fit')
})
