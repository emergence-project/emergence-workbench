// 저장한 PR의 바뀐 줄과 화면의 「바뀐 곳」 (명세 133 C27). 「바뀐 곳」이 docHunks를 그대로 그리는지는 화면의 edit.test.tsx가 본다
import { docHunks, splitFront, withBody } from '@rw/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fixture, GOAL, SPEC, type Fixture } from './appDocsWrite.fixture.js'

vi.setConfig({ testTimeout: 30_000 })
let f: Fixture, a: ReturnType<Fixture['start']>
beforeEach(() => { f = fixture(); a = f.start(); f.st.checks = 'PENDING' })
afterEach(async () => { await a.writer.idle(); f.clean() })

/** 저장하기 전에 화면이 보인 「바뀐 곳」과, 저장해 열린 PR에서 git이 말하는 바뀐 줄 */
async function saved(path: string, change: (t: string) => string) {
  // 편집기(DocEdit.tsx)와 같게: 본문만 고치고, 견줄 글은 withBody로 만든다
  const from = await f.text(a.docs, path), body = change(splitFront(from).body), to = withBody(from, body)
  expect(to).not.toBe(from)
  const pr = f.st.prs.length, hunks = docHunks(from, to)
  await a.writer.do({ op: 'save', path, hash: await f.hash(a.docs, path), body }); await a.writer.idle()
  expect(f.st.prs).toHaveLength(pr + 1)
  const diff = f.g(f.origin, 'diff', '--unified=0', '--minimal', `main...${f.st.prs[pr]!.branch}`, '--', path).split('\n').slice(4), lines = (sign: string) => diff.filter((l) => l.startsWith(sign)).map((l) => l.slice(1))
  return { shown: { del: hunks.flatMap((h) => h.del), add: hunks.flatMap((h) => h.add) }, inPr: { del: lines('-'), add: lines('+') } }
}

it('떨어진 두 곳을 고쳐 저장하면 PR의 바뀐 줄이 「바뀐 곳」과 같다', async () => {
  const { shown, inPr } = await saved(GOAL, (t) => t.replace('첫 글', '새 글').replace(/([^\n]*)마지막 줄/, '더한 줄\n$1끝 줄'))
  expect(inPr).toEqual(shown)
  expect(shown.del).toHaveLength(2)
})
it('승인한 명세의 승인할 칸을 고치면 PR에는 앱이 적은 「고침:」 줄만 더 있다', async () => {
  f.st.checks = 'SUCCESS'
  await a.writer.do({ op: 'approve', path: SPEC, hash: await f.hash(a.docs, SPEC) }); await a.writer.pump(); await a.writer.idle()
  f.st.checks = 'PENDING'
  const { shown, inPr } = await saved(SPEC, (t) => t.replace('C1. 하나', 'C1. 둘'))
  expect(inPr.del).toEqual(shown.del)
  expect(inPr.add.filter((l) => /^고침: /.test(l))).toHaveLength(1)
  expect(inPr.add.filter((l) => l && !/^고침: /.test(l))).toEqual(shown.add)
})
