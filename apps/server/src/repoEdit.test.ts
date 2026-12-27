// 파일 탭에서 저장소의 글 파일을 바로 고친다 (12/27 피드백 18:10)
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const YAML_FILE = 'workbench/research.yaml'
const at = (file: string) => path.join(repo, file)
const read = (file: string) => fs.readFileSync(at(file), 'utf8')
const put = (file: string, text: string | Buffer) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), text) }
const get = async (file: string) => (await app.inject({ method: 'GET', url: `${R}/file?body=1&path=${encodeURIComponent(file)}` })).json() as { text: string; hash?: string }
const save = (file: string, text: string, baseHash: string, headers: Record<string, string> = {}) => app.inject({ method: 'PUT', url: `${R}/file`, payload: { path: file, text, baseHash }, headers })

beforeAll(() => {
  put('config/run.toml', 'steps = 3\n')
  put('docs/plan.md', '---\ntitle: Plan\n---\n\n# Plan\n')
  put('docs/locked.md', '---\nlocked: true\n---\n\n# Locked\n')
})

describe('저장소의 글 파일 고치기', () => {
  it('research.yaml에 한 줄을 더해 저장한다', async () => {
    const d = await get(YAML_FILE)
    const next = `${d.text.trimEnd()}\ntask-format: 2\n`
    const r = await save(YAML_FILE, next, d.hash!)
    expect(r.statusCode).toBe(200)
    expect(read(YAML_FILE)).toBe(next)
    expect((await get(YAML_FILE)).hash).toBe(r.json().hash)
  })

  it('workbench/ 밖의 글 · 설정 파일을 고친다. 머리말도 원문 그대로다', async () => {
    for (const [file, text] of [['config/run.toml', 'steps = 4\n'], ['docs/plan.md', '---\ntitle: New\n---\n\n# New\n']] as const) {
      expect((await save(file, text, (await get(file)).hash!)).statusCode).toBe(200)
      expect(read(file)).toBe(text)
    }
  })

  it.skipIf(process.platform === 'win32')('실행 표시를 지킨다', async () => {
    put('scripts/run.sh', '#!/bin/sh\n'); fs.chmodSync(at('scripts/run.sh'), 0o755)
    await save('scripts/run.sh', '#!/bin/sh\necho hi\n', (await get('scripts/run.sh')).hash!)
    expect(read('scripts/run.sh')).toContain('echo hi')
    expect(fs.statSync(at('scripts/run.sh')).mode & 0o111).toBe(0o111)
  })

  it('바깥에서 바뀐 파일은 덮어쓰지 않는다', async () => {
    const d = await get('config/run.toml')
    put('config/run.toml', 'steps = 9\n')
    expect((await save('config/run.toml', 'steps = 5\n', d.hash!)).statusCode).toBe(409)
    expect(read('config/run.toml')).toBe('steps = 9\n')
  })

  it('문법이 틀린 YAML은 저장하지 않고 줄을 알린다. research.yaml은 맵이어야 한다', async () => {
    const d = await get(YAML_FILE)
    const bad = await save(YAML_FILE, 'title: A\nquestion: "열린 따옴표\n', d.hash!)
    expect(bad.statusCode).toBe(422)
    expect(bad.json().error).toMatch(/\d+번째 줄/)
    for (const text of ['', '- a\n', 'a: 1\n---\nb: 2\n']) expect((await save(YAML_FILE, text, d.hash!)).statusCode).toBe(422)
    expect(read(YAML_FILE)).toBe(d.text)
  })

  it('앱이 쓰는 파일 · 노트 · 잠긴 파일 · 지침 · 큰 파일 · 글이 아닌 파일은 해시를 주지 않고 저장도 거절한다', async () => {
    put('workbench/tasks/x.md', '# x\n')
    put('AGENTS.md', '# Rules\n')
    put('big.txt', 'a'.repeat(1024 * 1024 + 1))
    put('latin.txt', Buffer.from([0x63, 0x61, 0x66, 0xe9]))
    put('own/main.tex', '\\documentclass{article}\\begin{document}\\input{part}\\end{document}\n')
    put('own/part.tex', '\\section{Part}\n')
    const yaml = read(YAML_FILE)
    fs.writeFileSync(at(YAML_FILE), 'title: T\nsources:\n  manuscript: own/main.tex\n')
    try {
      for (const file of ['workbench/tasks/x.md', 'docs/locked.md', 'AGENTS.md', 'big.txt', 'latin.txt', 'own/main.tex', 'own/part.tex']) {
        const before = fs.readFileSync(at(file))
        expect([file, (await get(file)).hash]).toEqual([file, undefined])
        expect([file, (await save(file, 'x\n', 'x')).statusCode]).not.toEqual([file, 409])
        expect((await save(file, 'x\n', 'x')).statusCode).toBeGreaterThanOrEqual(400)
        expect(fs.readFileSync(at(file)).equals(before)).toBe(true)
      }
    } finally { fs.writeFileSync(at(YAML_FILE), yaml) }
  })

  it('저장소 밖 · .git · 링크로 돌아가는 길을 거절한다', async () => {
    const out = path.join(tmp, 'outside.txt')
    fs.writeFileSync(out, 'out\n')
    fs.symlinkSync(out, at('link.txt'))
    fs.symlinkSync(at('workbench/tasks/x.md'), at('task-link.md'))
    for (const file of ['../outside.txt', '.git/config', 'link.txt', 'task-link.md', 'none.txt']) expect([file, (await save(file, 'x\n', 'x')).statusCode >= 400 && (await save(file, 'x\n', 'x')).statusCode !== 409]).toEqual([file, true])
    expect(fs.readFileSync(out, 'utf8')).toBe('out\n')
    expect(read('workbench/tasks/x.md')).toBe('# x\n')
  })

  it('에이전트의 저장은 거절한다', async () => {
    const d = await get('config/run.toml')
    expect((await save('config/run.toml', 'steps = 1\n', d.hash!, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect(read('config/run.toml')).toBe(d.text)
  })
})
