// 라이브러리의 논문 기록이 앱 밖에서 바뀌면 논문 목록을 다시 읽는다 (안정성 검토 #19). 파일 감시는 흉내다: 감시를 막는 곳에서도 돈다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { LibraryReadIndex } from './libraryReadIndex.js'
import type { watchLibrary } from './libraryWatch.js'

let emit: Parameters<typeof watchLibrary>[1] = () => { throw new Error('라이브러리를 감시하지 않음') }
vi.mock('./libraryWatch.js', async (load) => ({
  ...await load<typeof import('./libraryWatch.js')>(),
  watchLibrary: (_lib: string, f: typeof emit) => { emit = f; return { close: async () => {} } },
}))

it('지금 자리(.workbench/)와 옛 자리(workbench/)의 논문 기록에 논문 캐시를 비우고, 개념노트 기록에는 비우지 않는다', async () => {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-paper-records-'))
  const lib = path.join(tmp, 'library')
  fs.mkdirSync(lib)
  fs.writeFileSync(path.join(tmp, 'config.yaml'), `library: ${lib}\nresearches: []\n`)
  const app = buildApp({ configDir: tmp, sandbox: true, watch: true })
  try {
    const papers = vi.spyOn(LibraryReadIndex.prototype, 'invalidatePapers')
    emit('records', '.workbench/comments/concept-a.md')
    expect(papers).toHaveBeenCalledTimes(0)
    emit('records', '.workbench/comments/paper-a.md')
    expect(papers).toHaveBeenCalledTimes(1)
    emit('records', 'workbench/comments/paper-a.md')
    expect(papers).toHaveBeenCalledTimes(2)
  } finally { vi.restoreAllMocks(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
})
