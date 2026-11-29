import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { app, R, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Claude', '-c', 'user.email=claude@agents.emergence-workbench', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' })

describe('정보 칸 고친 때 API (11/30 8e)', () => {
  it('논문: references.bib · papers.yaml의 그 항목을 마지막으로 고친 커밋, 커밋 전 고침, 없는 키는 404', async () => {
    const lib = path.join(tmp, 'last-commit-lib')
    fs.mkdirSync(lib, { recursive: true })
    fs.writeFileSync(path.join(lib, 'references.bib'), '@article{one2020,\n  title = {One},\n}\n')
    git(lib, 'init', '-q', '-b', 'main'); git(lib, 'add', '-A'); git(lib, 'commit', '-qm', '처음')
    app.registry.setLibrary(lib)
    const r = await app.inject({ method: 'GET', url: '/api/papers/one2020/last' })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ commit: { authors: [{ name: 'Claude', agent: true }] }, uncommitted: false })
    fs.writeFileSync(path.join(lib, 'papers.yaml'), 'one2020:\n  projects: [x]\n')
    expect((await app.inject({ method: 'GET', url: '/api/papers/one2020/last' })).json().uncommitted).toBe(true)
    expect((await app.inject({ method: 'GET', url: '/api/papers/nobody/last' })).statusCode).toBe(404)
  })

  it('맡긴 일 보고서: 작업 파일의 마지막 커밋 (git이 아닌 예제 저장소면 둘 다 없음), 없는 일은 404', async () => {
    const made = await app.inject({ method: 'POST', url: `${R}/tasks`, payload: { title: '검산', task: '식 3을 확인', endCondition: '식 3이 식 2와 같음' } })
    const id = made.json().task.id as string
    const r = await app.inject({ method: 'GET', url: `${R}/tasks/${id}/last` })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toEqual({ commit: null, uncommitted: false })
    expect((await app.inject({ method: 'GET', url: `${R}/tasks/2026-01-01-none/last` })).statusCode).toBe(404)
  })

  it('그림: 그림 파일과 figures.yaml의 그 그림 항목, 다른 그림의 항목만 고치면 올리기 전이 아니다, 없는 그림은 404', async () => {
    const lib = path.join(tmp, 'last-commit-fig-lib')
    fs.mkdirSync(path.join(lib, 'figures'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'figures', 'a.svg'), '<svg/>')
    fs.writeFileSync(path.join(lib, 'figures', 'b.svg'), '<svg/>')
    git(lib, 'init', '-q', '-b', 'main'); git(lib, 'add', '-A'); git(lib, 'commit', '-qm', '처음')
    app.registry.setLibrary(lib)
    const url = '/api/figures/last?id=library/a.svg'
    expect((await app.inject({ method: 'GET', url })).json()).toMatchObject({ commit: { authors: [{ name: 'Claude', agent: true }] }, uncommitted: false })
    fs.writeFileSync(path.join(lib, 'figures', 'figures.yaml'), 'b.svg:\n  description: 둘\n')
    expect((await app.inject({ method: 'GET', url })).json().uncommitted).toBe(false)
    fs.writeFileSync(path.join(lib, 'figures', 'figures.yaml'), 'a.svg:\n  description: 하나\nb.svg:\n  description: 둘\n')
    expect((await app.inject({ method: 'GET', url })).json().uncommitted).toBe(true)
    expect((await app.inject({ method: 'GET', url: '/api/figures/last?id=library/none.svg' })).statusCode).toBe(404)
  })
})
