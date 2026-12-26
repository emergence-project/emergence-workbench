// 「배치 고치기」 단추는 오른쪽 레일 맨 아래에, 고칠 격자가 있는 화면에서만 보인다 (12/26)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { addLayoutEditor, currentLayoutEditor } from './layoutEdit'
import { RightRail } from './RightRail'

const rail = () => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><RightRail rid={null} fallback={['agent']} open={false} onPick={() => {}} /></QueryClientProvider>)
const undo: (() => void)[] = []
const put = (editing: boolean, toggle = () => {}) => { const off = addLayoutEditor({ editing, toggle }); undo.push(off); return off }
afterEach(() => { for (const f of undo.splice(0)) f() })

describe('오른쪽 레일의 배치 고치기', () => {
  it('고칠 격자가 없는 화면에는 없다', () => expect(rail()).not.toContain('data-ui="배치 고치기"'))
  it('격자가 있으면 맨 뒤에 있고, 고치는 동안 켜져 있다', () => {
    const off = put(false)
    expect(rail()).toMatch(/data-mode="agent".*data-ui="배치 고치기" aria-pressed="false"/)
    off()
    put(true)
    expect(rail()).toContain('data-ui="배치 고치기" aria-pressed="true"')
  })
  it('격자가 둘이면 나중 것을 고치고, 그것이 닫히면 앞의 것으로 돌아간다', () => {
    const hits: string[] = []
    put(false, () => { hits.push('앞') })
    const off = put(false, () => { hits.push('뒤') })
    currentLayoutEditor()?.toggle()
    off()
    currentLayoutEditor()?.toggle()
    expect(hits).toEqual(['뒤', '앞'])
  })
})
