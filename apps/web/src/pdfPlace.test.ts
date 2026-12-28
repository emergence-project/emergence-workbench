import { beforeEach, describe, expect, it } from 'vitest'
import { carryPdfPlace, keepPdfPlace, pdfPlace } from './pdfPlace'

const saved = new Map<string, string>()
beforeEach(() => {
  saved.clear()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } })
})

describe('PDF에서 읽던 자리', () => {
  it('넣기 전 논문에서 읽던 쪽과 배율을 추가한 논문에 잇는다', () => {
    keepPdfPlace('read:0000.10001', { page: 5, zoom: 1.25 })
    carryPdfPlace('read:0000.10001', 'sample2026')
    expect(pdfPlace('sample2026')).toEqual({ page: 5, zoom: 1.25 })
  })
  it('적어 둔 자리가 없으면 이미 있던 자리를 건드리지 않는다', () => {
    keepPdfPlace('sample2026', { page: 3, zoom: 1 })
    carryPdfPlace('read:0000.10001', 'sample2026')
    expect(pdfPlace('sample2026')).toEqual({ page: 3, zoom: 1 })
  })
  it('최근 200개만 남긴다', () => {
    for (let i = 0; i <= 200; i++) keepPdfPlace(`p${i}`, { page: 2, zoom: 1 })
    expect(pdfPlace('p0')).toBeUndefined()
    expect(pdfPlace('p1')).toEqual({ page: 2, zoom: 1 })
  })
})
