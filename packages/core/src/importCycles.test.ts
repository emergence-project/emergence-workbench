import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cycles, moduleGraph, runtimeImports } from './testing/importCycles.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))

describe('core 모듈의 불러오기', () => {
  it('서로 물린 모듈이 없다', () => {
    const graph = moduleGraph(ROOT)
    expect(graph.size).toBeGreaterThan(100) // 파일을 못 찾아 그냥 통과하지 않게
    expect([...graph.values()].flat().length).toBeGreaterThan(100) // `./x.js`로 적은 불러오기를 x.ts로 찾았다
    expect(cycles(graph)).toEqual([])
  }, 30_000)

  it('물린 묶음을 찾고, 타입만 가져온 것은 세지 않는다', () => {
    expect(cycles(new Map([['a', ['b']], ['b', ['c']], ['c', ['b']], ['d', ['a']]]))).toEqual([['b', 'c']])
    const text = `import type { A } from './a'\nimport { type B } from './b'\nimport { c, type D } from './c'\nexport type { E } from './e'\nexport { f } from './f'\nimport './g.css'\nconst h = () => import('./h')`
    expect(runtimeImports('x.ts', text)).toEqual(['./c', './f', './g.css', './h'])
  })
})
