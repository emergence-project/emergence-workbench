// 검토 글의 수 (명세 168): 꼴이 어긋난 글을 「고칠 것 없음」으로 세지 않는다
import { describe, expect, it } from 'vitest'
import { reviewCounts, reviewSaid } from './review-lines'

describe('검토의 수', () => {
  it('줄마다 센다. 굵은 글씨와 목록 표시가 붙어도 같다', () => {
    expect(reviewCounts('고칠 것: 부호\n- 볼 것: 가정')).toEqual({ fix: 1, look: 1 })
    expect(reviewCounts('- **고칠 것**: 부호\n**볼 것:** 가정')).toEqual({ fix: 1, look: 1 })
  })
  it('문제가 없다고 적었을 때만 0이고, 정한 꼴이 아니면 세지 못했다고 한다', () => {
    expect(reviewCounts('고칠 것 없음')).toEqual({ fix: 0, look: 0 })
    expect(reviewCounts('- **고칠 것 없음**')).toEqual({ fix: 0, look: 0 })
    expect(reviewCounts('부호가 틀렸습니다')).toEqual({ fix: 0, look: 0, odd: true })
    expect(reviewSaid({ fix: 0, look: 0, odd: true })).toContain('could not be counted')
  })
})
