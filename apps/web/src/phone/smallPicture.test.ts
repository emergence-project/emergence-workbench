import { describe, expect, it } from 'vitest'
import { smallSize } from './smallPicture'

describe('폰에서 붙이는 그림의 크기', () => {
  it('긴 쪽을 1600에 맞추고 비율을 지킨다', () => {
    expect(smallSize(4032, 3024)).toEqual({ w: 1600, h: 1200 })
    expect(smallSize(1170, 2532)).toEqual({ w: 739, h: 1600 })
  })
  it('작은 그림은 키우지 않는다', () => expect(smallSize(800, 600)).toEqual({ w: 800, h: 600 }))
})
