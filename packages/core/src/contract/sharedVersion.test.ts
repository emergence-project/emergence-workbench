// 함께 쓰는 상태의 계약 번호: 버전이 다를 때 읽기만 (11/29 결정 14)
import { describe, expect, it } from 'vitest'
import { SHARED_CONTRACT, contractGap, contractOf, sameContract } from './sharedVersion'

describe('계약 번호', () => {
  it('번호를 모르는 쪽(번호가 생기기 전의 앱)은 1로 본다', () => {
    expect(contractOf(undefined)).toBe(1)
    expect(contractOf('')).toBe(1)
    expect(contractOf('abc')).toBe(1)
    expect(contractOf(0)).toBe(1)
    expect(contractOf(2.5)).toBe(1)
    expect(contractOf(['2'])).toBe(1)
    expect(contractOf('3')).toBe(3)
    expect(contractOf(4)).toBe(4)
  })

  it('지금 번호는 2 (12/1 대화 종류별 설정): 번호가 생기기 전의 앱(1)과 이 버전은 서로 읽기만이고, 옛 쪽이 업데이트할 쪽이다', () => {
    expect(SHARED_CONTRACT).toBe(2)
    expect(sameContract(SHARED_CONTRACT, undefined)).toBe(false)
    expect(contractGap(undefined, String(SHARED_CONTRACT))).toEqual({ here: 1, server: 2, older: 'here' })
  })

  it('번호가 다르면 낮은 쪽이 업데이트할 쪽이다', () => {
    expect(sameContract(1, '2')).toBe(false)
    expect(contractGap(1, 2)).toEqual({ here: 1, server: 2, older: 'here' })
    expect(contractGap('3', undefined)).toEqual({ here: 3, server: 1, older: 'server' })
  })
})
