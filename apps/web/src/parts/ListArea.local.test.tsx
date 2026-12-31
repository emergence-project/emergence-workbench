import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { ListArea } from './ListArea'

const refs = vi.hoisted(() => ({ sync: vi.fn(), close: vi.fn(), key: vi.fn(), menu: 'ref-menu' }))
vi.mock('../RefMenu', () => ({ useRefMenu: () => refs }))
const field = vi.hoisted(() => vi.fn())
vi.mock('./SendArea', () => ({ SendArea: (props: unknown) => { field(props); return null } }))

it.each([true, false])('참조 메뉴와 검색 호출을 함께 제어한다 localOnly=%s', localOnly => {
  vi.clearAllMocks()
  const onText = vi.fn()
  const html = renderToStaticMarkup(<ListArea localOnly={localOnly} value="" onText={onText} onSend={() => {}}/>)
  const props = field.mock.calls[0]![0]
  props.onSelect({})
  props.onChange({ target: { value: '@alpha' } })
  expect(onText).toHaveBeenCalledWith('@alpha')
  expect(refs.sync).toHaveBeenCalledTimes(localOnly ? 0 : 2)
  expect(html.includes('ref-menu')).toBe(!localOnly)
})
