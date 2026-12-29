// 안전 규칙의 줄 (명세 157 C7): 목록의 첫머리가 앱의 글에 있고, 빼거나 고친 줄만 고른다
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MY_GUIDE_FILES, MY_GUIDE_IDS } from './guide.js'
import { missingSafety, SAFETY_STARTS } from './guideSafety.js'

const read = (file: string) => fs.readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')
describe('안전 규칙의 줄', () => {
  it('첫머리마다 앱의 글에 줄이 하나씩 있다', () => {
    for (const id of MY_GUIDE_IDS) if (SAFETY_STARTS[id]) expect(missingSafety(id, read(MY_GUIDE_FILES[id]), ''), id).toHaveLength(SAFETY_STARTS[id].length)
  })
  it('뺀 줄과 고친 줄만 고른다. 들여쓰기와 다른 줄의 고침은 보지 않는다', () => {
    const app = read(MY_GUIDE_FILES.research)
    expect(missingSafety('research', app, `${app}\n- 더한 줄`)).toEqual([])
    expect(missingSafety('research', app, app.replace(/^ +- /gm, '- ').replace('Every claim has evidence', 'X'))).toEqual([])
    expect(missingSafety('library', app, app.replace('Never change or delete raw data.', ''))).toEqual([expect.stringMatching(/^\*\*Manuscripts and raw data/)])
    expect(missingSafety('forms', app, '')).toEqual([])
  })
})
