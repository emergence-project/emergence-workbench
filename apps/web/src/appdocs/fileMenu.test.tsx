// 앱 문서의 파일 ⋯ 메뉴 (명세 133 C29): 파일 나무와 「정보」가 같은 메뉴를 열고, 폰에서는 이 컴퓨터의 것을 뺀다
import fs from 'node:fs'
import path from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { qk } from '../queries'
import { FileMenu } from './DocsSide'

const phone = { on: false }
vi.mock('../phoneLayout', async (load) => ({ ...await load<typeof import('../phoneLayout')>(), usePhone: () => phone.on }))
// 메뉴는 body에 그린다: 시험에서는 그 자리에 그려 항목을 읽는다
vi.mock('../parts/Popover', () => ({ Popover: ({ children }: { children: ReactNode }) => <div role="menu">{children}</div> }))

const FILE = '.agents/specs/1-x.md', at = { left: 0, right: 0, top: 0, bottom: 0 }
const items = (o: { from?: string; align?: 'end' } = {}) => {
  const client = new QueryClient()
  client.setQueryData(qk.appDocFile(FILE, o.from), { fullPath: `/somewhere/app/${FILE}` })
  return [...renderToStaticMarkup(<QueryClientProvider client={client}><FileMenu path={FILE} {...o} anchor={at} onClose={() => undefined} onSaid={() => undefined} /></QueryClientProvider>).matchAll(/<button[^>]*>([^<]+)</g)].map((m) => m[1])
}
const here = path.dirname(new URL(import.meta.url).pathname), source = (f: string) => fs.readFileSync(path.join(here, f), 'utf8')

describe('파일 ⋯ 메뉴 (C29)', () => {
  it('파일 나무와 「정보」의 ⋯는 같은 부품 하나를 연다', () => {
    expect(source('DocsSide.tsx')).toContain('menu={(path, p) => <FileMenu {...p} path={path} />}')
    expect(source('DocView.tsx')).toMatch(/data-ui="파일 줄 메뉴"[\s\S]{0,400}<FileMenu path=\{path\} from=\{from\}/)
    // 앱 문서에서 PathMenu를 직접 쓰는 곳은 FileMenu 하나다
    const direct = fs.readdirSync(here).filter((f) => /\.tsx$/.test(f) && !f.includes('.test.') && source(f).includes('<PathMenu'))
    expect(direct).toEqual(['DocsSide.tsx'])
    expect(items()).toEqual(items({ align: 'end' }))
  })
  it('이 컴퓨터에 있는 파일이면 전체 경로와 앱으로 열기까지 넷, 폰에서는 저장소 안 경로와 이름 둘이다', () => {
    phone.on = false
    expect(items()).toHaveLength(4)
    expect(items().slice(0, 3)).toEqual(['전체 경로 복사', '저장소 안 경로 복사', '이름 복사'])
    phone.on = true
    expect(items()).toEqual(['저장소 안 경로 복사', '이름 복사'])
    phone.on = false
  })
})
