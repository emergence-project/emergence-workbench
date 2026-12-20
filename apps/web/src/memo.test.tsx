import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MemoText } from './memo'

describe('MemoText list markers', () => {
  it('renders nested bullet depths with disc, circle, and square markers', () => {
    const html = renderToStaticMarkup(<MemoText text={'- 위\n  - 아래\n    - 더 아래'} />)
    expect(html).toContain('list-style-type:disc')
    expect(html).toContain('list-style-type:circle')
    expect(html).toContain('list-style-type:square')
    expect(html).toContain('margin-left:calc(var(--sp-4) * 1)')
  })

  it('keeps numbered lists ordered without replacing their markers', () => {
    const html = renderToStaticMarkup(<MemoText text={'1. 위\n  2. 아래'} />)
    expect(html).toContain('<ol>')
    expect(html).not.toContain('list-style-type:')
  })

  it('numbers items across sub-items and blank lines instead of restarting at 1', () => {
    const html = renderToStaticMarkup(<MemoText text={'1. 하나\n   - 하위\n\n1. 둘'} />)
    expect(html.match(/<ol>/g)).toHaveLength(1)
    expect(html).toContain('<li value="1"')
    expect(html).toContain('<li value="2"')
    expect(html).toContain('list-style-type:circle')
  })
})
