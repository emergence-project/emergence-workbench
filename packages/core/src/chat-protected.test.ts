import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isProtected, PROTECTED_LIST_FILE, protectedPaths } from './chat-protected.js'

const root = path.resolve(__dirname, '../../..')

describe('보호 목록 (12/4 D3)', () => {
  it('CI 스크립트(scripts/ci/protected.mjs)와 같은 목록을 읽는다', () => {
    const md = fs.readFileSync(path.join(root, PROTECTED_LIST_FILE), 'utf8')
    const ci = execFileSync('node', ['--input-type=module', '-e',
      `import fs from 'node:fs'; import { protectedPaths, LIST_FILE } from './scripts/ci/protected.mjs'; console.log(JSON.stringify({ file: LIST_FILE, paths: protectedPaths(fs.readFileSync(LIST_FILE, 'utf8')) }))`], { cwd: root, encoding: 'utf8' })
    expect(JSON.parse(ci)).toEqual({ file: PROTECTED_LIST_FILE, paths: protectedPaths(md) })
  })

  it('폴더는 그 아래 모두, 파일은 그 이름만, ~ 경로는 저장소 밖이라 보지 않는다. 대소문자는 가리지 않는다', () => {
    const paths = ['goals/', 'AGENTS.md', '~/.config/x/']
    expect(isProtected('goals/a.md', paths)).toBe(true)
    expect(isProtected('AGENTS.md', paths)).toBe(true)
    expect(isProtected('agents.md', paths)).toBe(true)
    expect(isProtected('Goals/b.md', paths)).toBe(true)
    expect(isProtected('docs/AGENTS.md', paths)).toBe(false)
    expect(isProtected('goalsx/a.md', paths)).toBe(false)
    expect(isProtected('.config/x/a', paths)).toBe(false)
    // 맥의 파일 시스템이 같은 파일로 여는 호환 글자 (긴 s · 전각 · 켈빈 기호, 12/4 D3 독립 검토)
    expect(isProtected('goal\u017f/a.md', paths)).toBe(true)
    expect(isProtected('\uff21\uff27\uff25\uff2e\uff34\uff33.md', paths)).toBe(true)
    expect(isProtected('apps/web/src/a.ts', ['scripts/ci/'])).toBe(false)
  })

  it('항목이 없거나, 경로 꼴이 틀리거나, 목록이 비면 던진다 (빠진 경로는 보호되지 않는다)', () => {
    expect(() => protectedPaths('# 없음')).toThrow()
    expect(() => protectedPaths('- **허락 없이 고치지 않는 것.**\n  - `apps/web/src`\n')).toThrow()
    expect(() => protectedPaths('- **허락 없이 고치지 않는 것.**\n  - 글만\n')).toThrow()
    expect(protectedPaths('- **허락 없이 고치지 않는 것.**\n  - `a/` · `b.md` · `baseHash`\n- 다음\n  - `c/`\n')).toEqual(['a/', 'b.md'])
    expect(protectedPaths('- **Never changed without permission.**\n  - `a/` · `b.md`\n- Next\n  - `c/`\n')).toEqual(['a/', 'b.md'])
  })
})
