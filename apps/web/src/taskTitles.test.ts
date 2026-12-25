// 작업 탭의 이름표: qk.tasks에 담는 읽기는 모두 이름표를 채운다 (12/26: 폰의 읽기가 채우지 않아 탭에 파일 이름이 남았다)
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : /\.tsx?$/.test(d.name) && !d.name.includes('.test.') ? [join(dir, d.name)] : []))

it('작업 목록을 받는 질의는 scanTasks로만 읽는다', () => {
  const bare = files(import.meta.dirname).filter((f) => /queryFn: \(\) => tasksApi\([^)]*\)\.scan\(\)/.test(readFileSync(f, 'utf8')))
  expect(bare).toEqual([])
})
