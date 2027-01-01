import { expect, it, vi } from 'vitest'
import { ConflictError } from './api/http'
import { textMergeFile, type TextDoc } from './textMerge'

const doc = (o: Partial<TextDoc> = {}) => textMergeFile({
  key: 'k', rid: 'r', path: 'notes/a.md', title: 'A', draft: () => ({ base: 'a\nb', text: 'a\nmine' }),
  read: async () => ({ text: 'a\r\ntheirs', hash: 'h1' }), write: async () => undefined, ...o,
})

it('초안이 없어졌으면 비교할 것이 없다', async () => {
  expect(await doc({ draft: () => null }).read()).toBeNull()
})

it('비교할 때 본 hash로 쓰고, 저장본의 줄바꿈을 지킨다', async () => {
  const write = vi.fn(async () => undefined), f = doc({ write })
  const got = await f.read()
  expect(got?.hash).toBe('h1')
  expect(write).not.toHaveBeenCalled()
  expect(await f.save(['a', 'both'], () => undefined, 'h1')).toBe(true)
  expect(write).toHaveBeenCalledWith('a\r\nboth', 'h1')
})

it('그사이 파일이 바뀌었으면 쓰지 않았다고 알리고, 다른 실패는 그대로 낸다', async () => {
  const f = (e: Error) => doc({ write: () => Promise.reject(e) })
  expect(await f(new ConflictError('h2')).save(['a'], () => undefined, 'h1')).toBe(false)
  await expect(f(new Error('offline')).save(['a'], () => undefined, 'h1')).rejects.toThrow('offline')
})

it('절 제목은 Markdown과 LaTeX에서만 찾는다', () => {
  expect(doc().head?.('## Setup')).toBe(true)
  expect(doc({ path: 'ch.tex' }).head?.('\\section{Setup}')).toBe(true)
  expect(doc({ path: 'run.py' }).head).toBeUndefined()
})
