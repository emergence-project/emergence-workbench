// 파일 쓰기 도우미: 심볼릭 링크를 따라 저장소 밖 파일을 고치지 않는다 (10/5 Codex 보안 검토)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { cloneFile, isInside, isOutside, writeAtomic } from './fsutil.js'

describe('cloneFile', () => {
  it('같은 내용의 파일을 만들고, 한쪽을 고쳐도 다른 쪽은 그대로다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-clone-'))
    try {
      const src = path.join(dir, '-원본 [1].csv'), dest = path.join(dir, '사본.csv')
      fs.writeFileSync(src, 'a,b\n1,2\n')
      cloneFile(src, dest)
      expect(fs.readFileSync(dest, 'utf8')).toBe('a,b\n1,2\n')
      // 이름을 바꿔 덮지 않고 그 파일에 바로 쓴다 (하드 링크였으면 둘 다 바뀐다)
      fs.appendFileSync(src, '3,4\n')
      expect(fs.readFileSync(dest, 'utf8')).toBe('a,b\n1,2\n')
      fs.writeFileSync(dest, 'x')
      expect(fs.readFileSync(src, 'utf8')).toBe('a,b\n1,2\n3,4\n')
      // 이미 있는 파일은 덮는다
      cloneFile(src, dest)
      expect(fs.readFileSync(dest, 'utf8')).toBe('a,b\n1,2\n3,4\n')
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('복제 명령이 없거나 실패하면 보통 복사한다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-clone-'))
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
    try {
      fs.writeFileSync(path.join(dir, 'a'), 'x')
      Object.defineProperty(process, 'platform', { ...platform, value: platform.value === 'darwin' ? 'linux' : 'darwin' })
      cloneFile(path.join(dir, 'a'), path.join(dir, 'b'))
      expect(fs.readFileSync(path.join(dir, 'b'), 'utf8')).toBe('x')
    } finally {
      Object.defineProperty(process, 'platform', platform)
      fs.rmSync(dir, { recursive: true, force: true })
    }
    expect(() => cloneFile(path.join(dir, 'none'), path.join(dir, 'c'))).toThrow()
  })
})

describe('writeAtomic', () => {
  it('링크는 따라가지 않고 그 자리에 새 파일을 둔다 (STATUS.md → ~/.zshrc 같은 링크)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-fsutil-'))
    const outside = path.join(dir, 'zshrc')
    fs.writeFileSync(outside, 'export PATH=x\n')
    const link = path.join(dir, 'repo', 'STATUS.md')
    fs.mkdirSync(path.dirname(link))
    fs.symlinkSync(outside, link)
    writeAtomic(link, '# 상태\n')
    expect(fs.readFileSync(outside, 'utf8')).toBe('export PATH=x\n')
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(false)
    expect(fs.readFileSync(link, 'utf8')).toBe('# 상태\n')
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('followLink가 허락한 곳만 링크를 따라 쓴다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-fsutil-'))
    const real = path.join(dir, 'export.bib')
    fs.writeFileSync(real, '')
    const link = path.join(dir, 'references.bib')
    fs.symlinkSync(real, link)
    writeAtomic(link, '@misc{a,}\n', { followLink: (r) => r.endsWith('.bib') })
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true)
    expect(fs.readFileSync(real, 'utf8')).toBe('@misc{a,}\n')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('isOutside · isInside', () => {
  it('treats names starting with two dots as inside', () => {
    for (const rel of ['..notes', 'a/..b', 'a', '']) expect(isOutside(rel)).toBe(false)
    for (const rel of ['..', '../a', path.join('..', 'a'), '/abs']) expect(isOutside(rel)).toBe(true)
    expect(isOutside(path.relative('/r/w', '/r/w/..notes/x'))).toBe(false)
    expect(isOutside(path.relative('/r/w', '/r/other'))).toBe(true)
    expect(isInside('/r/w', '/r/w')).toBe(true)
    expect(isInside('/r/w', '/r/w/x')).toBe(true)
    expect(isInside('/r/w', '/r/wx')).toBe(false)
  })
})

describe('파일 안전 (안정성 검토 #3)', () => {
  it('끝에 /가 붙은 폴더도 안쪽 파일을 안으로 본다', async () => {
    const { isInside } = await import('./fsutil.js')
    const path = await import('node:path')
    const dir = path.join(path.sep, 'a', 'b')
    expect(isInside(dir + path.sep, path.join(dir, 'c.md'))).toBe(true)
    expect(isInside(dir + path.sep, dir)).toBe(true)
    expect(isInside(dir + path.sep, path.join(path.sep, 'a', 'bc'))).toBe(false)
    // 뿌리 폴더는 예전처럼 아무것도 안으로 보지 않는다 (권한 판정이 넓어지지 않게)
    expect(isInside(path.sep, path.join(dir, 'c.md'))).toBe(false)
  })
  it('쓰다가 실패하면 임시 파일을 남기지 않고 원래 파일은 그대로다', async () => {
    const { writeAtomic } = await import('./fsutil.js')
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-atomic-'))
    try {
      const file = path.join(dir, 'x.json')
      fs.writeFileSync(file, 'old')
      // 같은 이름의 폴더로 바꾸면 rename이 실패한다
      const target = path.join(dir, 'd')
      fs.mkdirSync(path.join(target, 'inner'), { recursive: true })
      expect(() => writeAtomic(target, 'new')).toThrow()
      expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
      expect(fs.readFileSync(file, 'utf8')).toBe('old')
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
