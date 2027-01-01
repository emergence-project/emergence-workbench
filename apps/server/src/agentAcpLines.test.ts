// ACP 연결의 줄 나눔: 줄은 「\n」으로만 나눈다 (codexbox/lines.mjs). 읽지 못한 줄은 전처럼 넘긴다
import { spawn } from 'node:child_process'
import { expect, it } from 'vitest'
import { AcpConnection } from './acpConnection.js'

const AGENT = String.raw`
process.stdin.once('data', () => {
  const text = 'a\u2028b\u2029{"method":"x"}\u2028가🙂'
  const all = Buffer.from('not json\n\n' + JSON.stringify({ method: 'session/update', params: { text } }) + '\r\n' + JSON.stringify({ id: 1, result: { text } }) + '\n')
  const cut = all.length - 7 // 이모지의 가운데
  process.stdout.write(all.subarray(0, cut)); setTimeout(() => process.stdout.write(all.subarray(cut)), 30)
})`

it('글 안의 줄 나눔 글자와 조각난 글자를 그대로 받고, 읽지 못한 줄은 넘긴다', async () => {
  const seen: unknown[] = [], text = 'a\u2028b\u2029{"method":"x"}\u2028가🙂'
  const proc = spawn(process.execPath, ['-e', AGENT], { stdio: ['pipe', 'pipe', 'pipe'] })
  const conn = new AcpConnection(proc, (method, params) => seen.push([method, params]), async () => null)
  expect(await conn.request('t', {})).toEqual({ text })
  expect(seen).toEqual([['session/update', { text }]])
  proc.kill()
})
