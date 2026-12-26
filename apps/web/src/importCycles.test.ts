import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cycles, moduleGraph } from '@rw/core/testing/importCycles'

// 화면 모듈이 서로 물려 불러오지 않는지 본다 (12/22: 60개가 한 고리여서 불러오는 차례에 따라 깨질 수 있었고, 하나만 떼어 불러오거나 시험할 수 없었다).
// 실패하면 둘이 함께 쓰는 조각(상수 · 훅 · 작은 부품)을 작은 파일로 옮겨 양쪽이 그 파일을 부르게 한다.
// 계산은 core의 testing/importCycles.ts에 있고 서버 · core의 같은 시험과 함께 쓴다 (계산 자체의 시험은 core importCycles.test.ts).

const ROOT = path.dirname(fileURLToPath(import.meta.url))

describe('화면 모듈의 불러오기', () => {
  it('서로 물린 모듈이 없다', () => {
    const graph = moduleGraph(ROOT)
    expect(graph.size).toBeGreaterThan(300) // 파일을 못 찾아 그냥 통과하지 않게
    expect(cycles(graph)).toEqual([])
  }, 30_000) // 화면 파일을 모두 읽는다: 컴퓨터가 바쁘면 5초를 넘는다
})
