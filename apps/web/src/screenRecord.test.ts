import { describe, expect, it } from 'vitest'
import { cellSize, changedCells, MAX_SCENES, ScenePicker } from './screenRecord'

/** 160×100칸의 화면: 바탕 200, 앞에서부터 n칸은 v */
const grid = (n: number, v = 0) => new Uint8Array(16_000).fill(200).fill(v, 0, n)

describe('화면 녹화가 고르는 장면', () => {
  it('바뀐 때만 남기고, 사라졌다 돌아온 깜빡임은 두 장면으로 남긴다', () => {
    const p = new ScenePicker<string>()
    const at: [number, Uint8Array][] = [[0, grid(0)], [100, grid(0)], [200, grid(400)], [300, grid(0)], [400, grid(0)]]
    for (const [ms, g] of at) p.add(ms, g, () => `${ms}`)
    expect(p.scenes.map((s) => s.pic)).toEqual(['0', '200', '300'])
  })

  it('커서와 초 숫자만큼 작은 변화, 옅은 밝기 변화는 바뀐 것이 아니고 그림도 만들지 않는다', () => {
    const p = new ScenePicker<number>(); let made = 0
    for (const g of [grid(0), grid(5), grid(16_000, 190)]) p.add(0, g, () => ++made)
    expect(p.scenes).toHaveLength(1)
    expect(made).toBe(1)
  })

  it('내내 바뀌면 한도까지만 두고, 첫 장면 · 마지막 장면 · 크게 바뀐 장면을 남긴다', () => {
    const p = new ScenePicker<number>()
    // 조금씩(20칸) 바뀌다가 50번째에 크게 바뀌고 다시 조금씩
    for (let i = 0; i < 100; i++) p.add(i * 100, grid(i * 20 + (i >= 50 ? 9000 : 0)), () => i)
    const kept = p.scenes.map((s) => s.pic)
    expect(kept).toHaveLength(MAX_SCENES)
    expect(kept[0]).toBe(0)
    expect(kept.at(-1)).toBe(99)
    expect(kept).toContain(50)
    // 버린 뒤에도 적힌 차이는 남은 앞 장면과의 차이다
    p.scenes.forEach((s, i) => { const before = p.scenes[i - 1]; if (before) expect(s.cells).toBe(changedCells(before.grid, s.grid)) })
  })

  it('장면은 비율대로 줄이고, 작은 창은 키우지 않는다', () => {
    expect(cellSize(2880, 1800)).toEqual({ w: 770, h: 481 })
    expect(cellSize(600, 1200)).toEqual({ w: 241, h: 482 })
    expect(cellSize(400, 300)).toEqual({ w: 400, h: 300 })
  })
})
