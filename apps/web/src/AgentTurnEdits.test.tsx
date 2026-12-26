// 끝난 차례의 고친 파일 한 줄 (12/26): 접으면 「변경사항 n」과 합, 펼치면 파일마다 한 줄
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TurnEdits } from './AgentTurnEdits'

const edits = [{ file: 'a.ts', added: 5, removed: 2 }, { file: 'b.ts', added: 2, removed: 1 }]

describe('TurnEdits', () => {
  it('접힌 줄은 파일 수와 합만 보인다', () => {
    const html = renderToStaticMarkup(<TurnEdits chatId="c" edits={edits} onChanges={() => undefined} />)
    expect(html).toContain('kcard-thread-line')
    expect(html).toContain('변경사항 2')
    expect(html).toContain('+7')
    expect(html).toContain('−3')
    expect(html).not.toContain('a.ts')
  })
  it('펼치면 파일마다 한 줄이고, 변경사항 칸이 있을 때만 「변경사항 보기」가 있다', () => {
    const html = renderToStaticMarkup(<TurnEdits chatId="c" edits={edits} onChanges={() => undefined} start />)
    expect(html).toContain('a.ts')
    expect(html).toContain('b.ts')
    expect(html).toContain('접기')
    expect(html.match(/변경사항 보기/g)).toHaveLength(2)
    expect(renderToStaticMarkup(<TurnEdits chatId="c" edits={edits} start />)).not.toContain('변경사항 보기')
  })
})
