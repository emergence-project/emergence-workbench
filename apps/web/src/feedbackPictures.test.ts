import { describe, expect, it } from 'vitest'
import { fixPictures } from './feedbackPictures'

describe('처리 기록의 전후 그림', () => {
  const kinds = (p?: string[]) => fixPictures(p).map((x) => `${x.kind}:${x.path}`)
  it('두 장이면 전 · 후', () => expect(kinds(['a.png', 'b.png'])).toEqual(['before:a.png', 'after:b.png']))
  it('한 장이면 후다: 남길 때 그림이 없던 항목 (12/28 피드백)', () => expect(kinds(['b.png'])).toEqual(['after:b.png']))
  it('없으면 비고, 셋째부터는 보지 않는다', () => {
    expect(kinds()).toEqual([])
    expect(kinds(['a.png', 'b.png', 'c.png'])).toEqual(['before:a.png', 'after:b.png'])
  })
})
