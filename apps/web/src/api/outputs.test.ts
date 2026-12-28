// 이름 · 상태를 바꾼 뒤의 저장 (12/28): 열어 둔 편집이 든 앞 hash를 새 hash로 이어 보낸다
import { afterEach, describe, expect, it, vi } from 'vitest'
import { outputsApi } from './outputs'

afterEach(() => vi.unstubAllGlobals())

/** 서버 흉내: PATCH는 next에 든 hash를 차례로 돌려주고, 보낸 baseHash를 모은다 */
function server(...next: string[]) {
  const sent: string[] = []
  vi.stubGlobal('fetch', async (_: unknown, init?: RequestInit) => {
    sent.push((JSON.parse(String(init?.body)) as { baseHash: string }).baseHash)
    return new Response(JSON.stringify({ output: { hash: init?.method === 'PATCH' ? next.shift() : 'saved' } }), { headers: { 'content-type': 'application/json' } })
  })
  return sent
}

describe('작업물의 hash 잇기', () => {
  it('이름과 상태를 바꾼 뒤 앞 hash로 저장해도 지금 hash를 보낸다', async () => {
    const sent = server('b', 'c'), api = outputsApi('p1')
    await api.patch('o', 'a', { name: '발표.html' })
    await api.patch('o', 'b', { state: 'checked' })
    await api.editText('o', 'a', '글')
    expect(sent).toEqual(['a', 'b', 'c'])
  })
  it('다른 작업물이나 여기서 바꾸지 않은 hash는 그대로 보낸다', async () => {
    const sent = server('b'), api = outputsApi('p2')
    await api.patch('o', 'a', { state: 'archived' })
    await api.editText('other', 'a', '글')
    await api.editText('o', 'x', '글')
    expect(sent).toEqual(['a', 'a', 'x'])
  })
  it('되돌려 처음 hash로 돌아와도 끝난다', async () => {
    const sent = server('b', 'a'), api = outputsApi('p3')
    await api.patch('o', 'a', { state: 'archived' })
    await api.patch('o', 'b', { state: 'checked' })
    await api.editText('o', 'b', '글')
    expect(sent.at(-1)).toBe('a')
  })
})
