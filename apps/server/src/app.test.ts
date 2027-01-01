// 연구 등록, 노트 저장, 일지, 파일 감시, 서식, 컴파일, 화면 설정
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JournalEntry } from '@rw/core'
import { describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { COMPILE_STOPPED, judgeCompile } from './latex.js'
import { pathKeyOf } from './manuscript.js'
import { app, hasLatex, makeRepo, R, repo, tmp, useSampleApp, watchLive } from './testkit.js'
import { watchWorkbench, type WorkbenchEvent } from './watcher.js'
import { canWatch } from './testEnv.js'

const watch = await canWatch()

useSampleApp()

describe('연구 등록', () => {
  it('등록한 연구가 목록과 설정 파일에 남는다', async () => {
    const list = (await app.inject({ method: 'GET', url: '/api/researches' })).json()
    expect(list.researches).toContainEqual(expect.objectContaining({ id: 'sample-research', title: '예제 연구 — 5색 정리 재유도', available: true }))
    expect(fs.readFileSync(path.join(tmp, 'config/config.yaml'), 'utf8')).toContain(repo)
  })

  it('workbench가 없는 저장소는 확인 없이는 만들지 않고, 확인하면 만들되 다른 파일은 건드리지 않는다', async () => {
    const other = makeRepo('Other_Project', false)
    const ins = (await app.inject({ method: 'POST', url: '/api/researches/inspect', payload: { path: other } })).json()
    expect(ins).toMatchObject({ isGitRepo: true, hasWorkbench: false, errors: [] })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: other } })).statusCode).toBe(409)
    expect(fs.existsSync(path.join(other, 'workbench'))).toBe(false)

    const ok = (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: other, createWorkbench: true, title: '다른 연구' } })).json()
    expect(ok.id).toBe('other-project')
    expect(fs.readdirSync(path.join(other, 'workbench')).sort()).toEqual(['.gitignore', 'figures', 'log', 'preamble.tex', 'research.yaml'])
    expect(fs.readdirSync(other).sort()).toEqual(['.git', 'src', 'workbench'])
  })

  it('왼쪽 띠의 프로젝트 수는 판단할 맡긴 일 · 에이전트 고침 · 물은 기록 · 결정할 흐름 · 검토할 문서의 합이다 (노트 수는 세지 않는다)', async () => {
    const issues = (await app.inject({ method: 'GET', url: '/api/research-issues' })).json()
    const id = 'sample-research'
    expect(issues.counts[id] ?? 0).toBe((issues.tasks[id] ?? 0) + (issues.edits[id] ?? 0) + (issues.records[id] ?? 0) + (issues.problems[id] ?? 0) + (issues.reviews[id] ?? 0))
    expect(issues).not.toHaveProperty('notes')
  })

  it('없는 경로, 상대 경로, 두 번 등록을 거부한다', async () => {
    for (const p of [path.join(tmp, 'nope'), 'relative/path', repo]) {
      expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: p } })).statusCode).toBe(400)
    }
  })

  it('성격 · 분야는 등록할 때 정하고 나중에 바꿀 수 있으며, 설정 파일에만 남는다', async () => {
    const job = makeRepo('job-project')
    // 예전 화면처럼 tags로 보내도 "업무"는 성격, 나머지는 분야로 나눠 새 키로 쓴다
    const made = (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: job, tags: [' 업무 ', '#회사', '업무'] } })).json()
    expect(made).toMatchObject({ kind: 'work', fields: ['회사'], state: 'active', tags: ['업무', '회사'] })
    const cfg = () => fs.readFileSync(path.join(tmp, 'config', 'config.yaml'), 'utf8')
    expect(cfg()).toMatch(/path: .*job-project\n\s+kind: work\n\s+fields:\n\s+- 회사/)
    const url = `/api/researches/${made.id}`
    expect((await app.inject({ method: 'PATCH', url, payload: { tags: 'x' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url, payload: { kind: 'hobby' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url, payload: { state: 'stopped' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url, payload: { fields: ['가'.repeat(61)] } })).statusCode).toBe(400)
    // 보낸 것만 바꾼다
    const paused = (await app.inject({ method: 'PATCH', url, payload: { state: 'paused' } })).json()
    expect(paused).toMatchObject({ kind: 'work', fields: ['회사'], state: 'paused', rail: false })
    // 띠에 보이기 (10/10 12:59): 켜면 rail: true만 적고, 끄면 줄을 지운다
    expect((await app.inject({ method: 'PATCH', url, payload: { rail: 'yes' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url, payload: { rail: true } })).json()).toMatchObject({ state: 'paused', rail: true })
    expect(cfg()).toMatch(/job-project\n(\s+\w+:.*\n|\s+- .*\n)*\s+rail: true/)
    expect((await app.inject({ method: 'PATCH', url, payload: { rail: false } })).json()).toMatchObject({ rail: false })
    expect(cfg()).not.toMatch(/rail:/)
    // 프로젝트 색 (10/10 12:56): 고른 색만 적고, null이면 지워 자동 색으로
    expect((await app.inject({ method: 'PATCH', url, payload: { color: 'orange' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url, payload: { color: 'teal' } })).json()).toMatchObject({ color: 'teal' })
    expect(cfg()).toMatch(/color: teal/)
    expect((await app.inject({ method: 'PATCH', url, payload: { color: null } })).json()).not.toHaveProperty('color')
    expect(cfg()).not.toMatch(/color:/)
    const back = (await app.inject({ method: 'PATCH', url, payload: { kind: 'research', fields: ['Graph Theory'], state: 'active' } })).json()
    expect(back).toMatchObject({ kind: 'research', fields: ['Graph Theory'], state: 'active', tags: ['Graph Theory'] })
    expect(cfg()).not.toMatch(/job-project\n(\s+\w+:.*\n)*\s+state:/) // 진행(기본)은 적지 않는다
    await app.inject({ method: 'DELETE', url })
  })

  it('예전 설정(kind: work, 업무 태그)은 고칠 때까지 그대로 두고 성격 · 분야로 읽는다', async () => {
    const dir = path.join(tmp, 'config-legacy')
    fs.mkdirSync(dir)
    const file = path.join(dir, 'config.yaml')
    fs.writeFileSync(file, `researches:\n  - id: old\n    path: ${repo}\n    kind: work\n  - id: tagged\n    path: ${repo}\n    tags: [업무, 공부]\n  - id: plain\n    path: ${repo}\n    tags: [그래프이론]\n`)
    const legacy = buildApp({ configDir: dir })
    const list = (await legacy.inject({ method: 'GET', url: '/api/researches' })).json().researches
    expect(list.map((r: { kind: string; fields: string[]; state: string }) => [r.kind, r.fields, r.state])).toEqual([['work', [], 'active'], ['work', ['공부'], 'active'], ['research', ['그래프이론'], 'active']])
    // 다른 설정을 고쳐 저장해도 예전 키는 그대로 남는다
    await legacy.inject({ method: 'PUT', url: '/api/researches/order', payload: { ids: ['plain'] } })
    expect(fs.readFileSync(file, 'utf8')).toMatch(/id: tagged\n\s+path: .*\n\s+tags:\n\s+- 업무\n\s+- 공부/)
    // 고치면 새 키로
    await legacy.inject({ method: 'PATCH', url: '/api/researches/tagged', payload: { state: 'done' } })
    const text = fs.readFileSync(file, 'utf8')
    expect(text).toMatch(/id: tagged\n\s+path: .*\n\s+kind: work\n\s+fields:\n\s+- 공부\n\s+state: done/)
    expect(text).not.toMatch(/id: tagged\n(\s+\w+:.*\n|\s+- .*\n)*\s+tags:/)
    await legacy.close()
  })

  it('프로젝트 순서를 바꾸면 목록과 설정 파일이 그 순서가 된다', async () => {
    const dir = path.join(tmp, 'config-order')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'config.yaml'), `researches:\n  - id: a\n    path: ${repo}\n  - id: b\n    path: ${repo}\n  - id: c\n    path: ${repo}\n`)
    const ordered = buildApp({ configDir: dir })
    expect((await ordered.inject({ method: 'PUT', url: '/api/researches/order', payload: { ids: 'a' } })).statusCode).toBe(400)
    const res = (await ordered.inject({ method: 'PUT', url: '/api/researches/order', payload: { ids: ['c', 'a', 'zz'] } })).json()
    expect(res.researches.map((r: { id: string }) => r.id)).toEqual(['c', 'a', 'b']) // 빠진 것은 뒤에
    const again = buildApp({ configDir: dir })
    expect((await again.inject({ method: 'GET', url: '/api/researches' })).json().researches.map((r: { id: string }) => r.id)).toEqual(['c', 'a', 'b'])
    await ordered.close(); await again.close()
  })

  it('등록 해제는 목록에서만 빼고 파일은 지우지 않는다', async () => {
    const third = makeRepo('third')
    const { id } = (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: third } })).json()
    expect((await app.inject({ method: 'DELETE', url: `/api/researches/${id}` })).statusCode).toBe(200)
    expect(fs.existsSync(path.join(third, 'workbench/notes/kempe-chains/main.tex'))).toBe(true)
  })

  it('목록에서 뺀 프로젝트는 설정과 순서째 되돌린다', async () => {
    const dir = path.join(tmp, 'config-restore')
    fs.mkdirSync(dir)
    const b = makeRepo('restore-b')
    fs.writeFileSync(path.join(dir, 'config.yaml'), `researches:\n  - id: a\n    path: ${repo}\n  - id: b\n    path: ${b}\n    kind: work\n    fields: [물리]\n    color: violet\n  - id: c\n    path: ${repo}\n`)
    const one = buildApp({ configDir: dir })
    const ids = async () => (await one.inject({ method: 'GET', url: '/api/researches' })).json().researches.map((r: { id: string }) => r.id)
    expect((await one.inject({ method: 'POST', url: '/api/researches/b/restore' })).statusCode).toBe(404)
    expect((await one.inject({ method: 'DELETE', url: '/api/researches/b' })).statusCode).toBe(200)
    expect(await ids()).toEqual(['a', 'c'])
    const back = await one.inject({ method: 'POST', url: '/api/researches/b/restore' })
    expect(back.statusCode).toBe(200)
    expect(back.json()).toMatchObject({ id: 'b', kind: 'work', fields: ['물리'], color: 'violet' })
    expect(await ids()).toEqual(['a', 'b', 'c'])
    expect((await one.inject({ method: 'POST', url: '/api/researches/b/restore' })).statusCode).toBe(404)
    await one.close()
  })

  it('뺀 줄은 설정에 남아 앱을 다시 켠 뒤에도 되돌린다', async () => {
    const dir = path.join(tmp, 'config-restore-reopen')
    fs.mkdirSync(dir)
    const b = makeRepo('reopen-b')
    fs.writeFileSync(path.join(dir, 'config.yaml'), `researches:\n  - id: a\n    path: ${repo}\n  - id: b\n    path: ${b}\n    kind: work\n    fields: [물리]\n    color: violet\n  - id: c\n    path: ${repo}\n`)
    const one = buildApp({ configDir: dir })
    expect((await one.inject({ method: 'GET', url: '/api/research-removed' })).json()).toEqual({ removed: [] })
    expect((await one.inject({ method: 'DELETE', url: '/api/researches/b' })).statusCode).toBe(200)
    await one.close()
    const two = buildApp({ configDir: dir }) // 다시 켠 앱
    const removed = (await two.inject({ method: 'GET', url: '/api/research-removed' })).json().removed
    expect(removed).toMatchObject([{ id: 'b', path: b, missing: false }])
    const back = await two.inject({ method: 'POST', url: '/api/researches/b/restore' })
    expect(back.statusCode).toBe(200)
    expect(back.json()).toMatchObject({ id: 'b', kind: 'work', fields: ['물리'], color: 'violet' })
    expect((await two.inject({ method: 'GET', url: '/api/researches' })).json().researches.map((r: { id: string }) => r.id)).toEqual(['a', 'b', 'c'])
    expect((await two.inject({ method: 'GET', url: '/api/research-removed' })).json()).toEqual({ removed: [] })
    expect(fs.readFileSync(path.join(dir, 'config.yaml'), 'utf8')).not.toContain('removedResearches')
    await two.close()
  })

  it('뺀 줄은 최근 10개만 남고, 같은 폴더를 다시 등록하면 지워진다', async () => {
    const dir = path.join(tmp, 'config-restore-keep')
    fs.mkdirSync(dir)
    const repos = Array.from({ length: 12 }, (_, i) => makeRepo(`keep-${i}`))
    fs.writeFileSync(path.join(dir, 'config.yaml'), `researches:\n${repos.map((p, i) => `  - id: p${i}\n    path: ${p}\n`).join('')}`)
    const one = buildApp({ configDir: dir })
    for (let i = 0; i < 12; i++) expect((await one.inject({ method: 'DELETE', url: `/api/researches/p${i}` })).statusCode).toBe(200)
    const removed = (await one.inject({ method: 'GET', url: '/api/research-removed' })).json().removed.map((r: { id: string }) => r.id)
    expect(removed).toEqual(['p11', 'p10', 'p9', 'p8', 'p7', 'p6', 'p5', 'p4', 'p3', 'p2']) // 새것부터, 오래된 둘은 버림
    expect((await one.inject({ method: 'POST', url: '/api/researches/p0/restore' })).statusCode).toBe(404)
    const again = await one.inject({ method: 'POST', url: '/api/researches', payload: { path: fs.realpathSync(repos[11]!) } })
    expect(again.statusCode).toBe(200)
    expect((await one.inject({ method: 'GET', url: '/api/research-removed' })).json().removed.map((r: { id: string }) => r.id)).not.toContain('p11')
    await one.close()
  })

  it('폴더가 사라졌으면 되돌리지 않고 까닭을 알리며, 줄은 남긴다', async () => {
    const dir = path.join(tmp, 'config-restore-gone')
    fs.mkdirSync(dir)
    const gone = makeRepo('gone-b')
    fs.writeFileSync(path.join(dir, 'config.yaml'), `researches:\n  - id: a\n    path: ${repo}\n  - id: g\n    path: ${gone}\n`)
    const one = buildApp({ configDir: dir })
    expect((await one.inject({ method: 'DELETE', url: '/api/researches/g' })).statusCode).toBe(200)
    fs.rmSync(gone, { recursive: true, force: true })
    expect((await one.inject({ method: 'GET', url: '/api/research-removed' })).json().removed).toMatchObject([{ id: 'g', missing: true }])
    const res = await one.inject({ method: 'POST', url: '/api/researches/g/restore' })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toMatch(/폴더를 찾을 수 없어|folder is missing/)
    expect((await one.inject({ method: 'GET', url: '/api/researches' })).json().researches.map((r: { id: string }) => r.id)).toEqual(['a'])
    expect((await one.inject({ method: 'GET', url: '/api/research-removed' })).json().removed).toHaveLength(1)
    await one.close()
  })
})

describe('노트 저장', () => {
  const file = 'workbench/notes/broken-example/main.tex'
  it('읽은 뒤 바뀌지 않았으면 저장하고, 바뀌었으면 덮어쓰지 않는다', async () => {
    const read = (await app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent(file)}` })).json()
    const saved = await app.inject({ method: 'PUT', url: `${R}/manuscript/part`, payload: { file, content: `${read.content}% 추가\n`, baseHash: read.hash } })
    expect(saved.statusCode).toBe(200)
    fs.appendFileSync(path.join(repo, file), '% 에이전트 수정\n')
    const stale = await app.inject({ method: 'PUT', url: `${R}/manuscript/part`, payload: { file, content: 'x', baseHash: saved.json().hash } })
    expect(stale.statusCode).toBe(409)
    expect(fs.readFileSync(path.join(repo, file), 'utf8')).toContain('% 에이전트 수정')
  })

  it('저장소 밖을 가리키는 경로와 링크를 거부한다', async () => {
    expect((await app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent('../outside.tex')}` })).statusCode).toBeGreaterThanOrEqual(400)
    const outside = path.join(tmp, 'outside.tex')
    fs.writeFileSync(outside, 'secret')
    fs.mkdirSync(path.join(repo, 'workbench/notes/escape'))
    fs.symlinkSync(outside, path.join(repo, 'workbench/notes/escape/main.tex'))
    const res = await app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent('workbench/notes/escape/main.tex')}` })
    expect(res.statusCode).toBeGreaterThanOrEqual(400)
    expect(res.body).not.toContain('secret')
    fs.rmSync(path.join(repo, 'workbench/notes/escape'), { recursive: true })
  })
})

describe('일지', () => {
  // 할 일의 정본은 기록 파일이다 (2026-10-16). 일지에는 메모를 적고, 앱이 상태 · 완료를 남긴다. 예전 일지의 할 일은 읽고 체크만 한다
  const legacyLog = (date: string, body: string) => {
    const log = path.join(repo, 'workbench/log', `${date}.md`)
    fs.mkdirSync(path.dirname(log), { recursive: true })
    fs.writeFileSync(log, body)
    return log
  }

  it('메모를 남기고, 할 일은 일지에 직접 적지 않는다', async () => {
    const memo = await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'memo', text: '연구 전체 메모 $x$' } })
    expect(memo.json().entry).toMatchObject({ kind: 'memo', target: '연구', text: '연구 전체 메모 $x$' })
    const todo = await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'todo', target: 'kempe-chains', text: '유일성 조건 적기' } })
    expect(todo.statusCode).toBe(400)
    expect(((await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]).some((e) => e.kind === 'todo')).toBe(false)
  })

  it('예전 일지의 할 일을 끝내면 그날 완료 기록이 한 번 붙는다', async () => {
    const date = '2026-10-06'
    legacyLog(date, '# 2026-10-06\n\n## 09:00 · 할 일 · kempe-chains\n- [ ] 유일성 조건 적기\n')
    const todo = ((await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]).find((e) => e.date === date)!
    const done = (await app.inject({ method: 'PATCH', url: `${R}/journal/${date}/${todo.index}`, payload: { done: true, was: todo.text } })).json().entry
    expect(done.done).toBe(true)
    const entries = (await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries
    expect(entries[0]).toMatchObject({ kind: 'done', target: 'kempe-chains', text: '유일성 조건 적기' })
    // 이미 끝낸 할 일을 다시 끝냄으로 보내도, 되돌려도 완료 기록은 더 생기지 않는다
    await app.inject({ method: 'PATCH', url: `${R}/journal/${date}/${todo.index}`, payload: { done: true, was: todo.text } })
    await app.inject({ method: 'PATCH', url: `${R}/journal/${date}/${todo.index}`, payload: { done: false, was: todo.text } })
    const again = (await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries
    expect(again.filter((e: { kind: string }) => e.kind === 'done')).toHaveLength(1)
  })

  it('메모 · 예전 할 일을 고치고 지운다. 그새 바뀐 기록은 건드리지 않는다', async () => {
    const memo = (await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'memo', text: '고칠 메모' } })).json().entry
    const url = (e: { date: string; index: number }) => `${R}/journal/${e.date}/${e.index}`
    const edited = (await app.inject({ method: 'PATCH', url: url(memo), payload: { text: '고친 메모', was: '고칠 메모' } })).json().entry
    expect(edited).toMatchObject({ kind: 'memo', text: '고친 메모', index: memo.index })
    expect((await app.inject({ method: 'PATCH', url: url(memo), payload: { text: 'x', was: '고칠 메모' } })).statusCode).toBe(409)
    legacyLog('2026-10-05', '## 09:00 · 할 일 · 연구\n- [ ] 지울 할 일\n')
    expect((await app.inject({ method: 'DELETE', url: `${R}/journal/2026-10-05/0?was=${encodeURIComponent('지울 할 일')}` })).statusCode).toBe(200)
    const texts = (await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries.map((e: { text: string }) => e.text)
    expect(texts).toContain('고친 메모')
    expect(texts).not.toContain('지울 할 일')
  })

  it('할 일 체크는 화면이 본 글과 같을 때만 한다 (그새 줄이 끼어 번호가 밀리면 409)', async () => {
    const date = '2026-10-07'
    const log = legacyLog(date, '## 09:00 · 할 일 · kempe-chains\n- [ ] 첫 할 일\n\n## 09:01 · 할 일 · kempe-chains\n- [ ] 둘째 할 일\n')
    const seen = ((await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]).find((e) => e.date === date && e.text === '첫 할 일')!
    // 에이전트가 맨 앞에 할 일을 끼워 넣는다
    fs.writeFileSync(log, '## 08:59 · 할 일 · kempe-chains\n- [ ] 끼어든 할 일\n\n' + fs.readFileSync(log, 'utf8'))
    const res = await app.inject({ method: 'PATCH', url: `${R}/journal/${date}/${seen.index}`, payload: { done: true, was: seen.text } })
    expect(res.statusCode).toBe(409)
    expect(fs.readFileSync(log, 'utf8')).not.toContain('[x]')
    expect((await app.inject({ method: 'PATCH', url: `${R}/journal/${date}/${seen.index}`, payload: { done: true } })).statusCode).toBe(400)
    fs.rmSync(log)
  })

  it('완료 기록만 지우고 원래 할 일의 완료 표시를 보존한다. 완료 고치기와 상태 지우기는 거부한다', async () => {
    const text = '완료 기록 지우기 검증'
    legacyLog('2026-10-04', `## 09:00 · 할 일 · kempe-chains\n- [ ] ${text}\n`)
    const todo = ((await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]).find((e) => e.text === text)!
    const url = (e: JournalEntry) => `${R}/journal/${e.date}/${e.index}`
    expect((await app.inject({ method: 'PATCH', url: url(todo), payload: { done: true, was: todo.text } })).statusCode).toBe(200)
    const entries = (await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]
    const done = entries.find((e) => e.kind === 'done' && e.text === text)!
    const log = path.join(repo, 'workbench/log', `${done.date}.md`)
    fs.appendFileSync(log, '\n## 23:59 · 상태 · kempe-chains\n진행 → 해결\n')
    const before = fs.readFileSync(log, 'utf8')
    const status = ((await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]).find((e) => e.kind === 'status' && e.time === '23:59' && e.date === done.date)!
    expect((await app.inject({ method: 'PATCH', url: url(done), payload: { text: '바꾼 완료 기록', was: text } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'DELETE', url: `${url(done)}?was=${encodeURIComponent('다른 글')}` })).statusCode).toBe(409)
    expect((await app.inject({ method: 'PATCH', url: url(status), payload: { text: '바꾼 상태', was: status.text } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'DELETE', url: `${url(status)}?was=${encodeURIComponent(status.text)}` })).statusCode).toBe(400)
    expect(fs.readFileSync(log, 'utf8')).toBe(before)
    expect((await app.inject({ method: 'DELETE', url: `${url(done)}?was=${encodeURIComponent(text)}` })).statusCode).toBe(200)
    const remaining = (await app.inject({ method: 'GET', url: `${R}/journal` })).json().entries as JournalEntry[]
    expect(remaining.find((e) => e.kind === 'todo' && e.text === text)?.done).toBe(true)
    expect(remaining.some((e) => e.kind === 'done' && e.text === text)).toBe(false)
  })

  it('상태 · 완료 기록을 손으로 남기거나 없는 노트에 붙이는 것은 거부한다', async () => {
    expect((await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'status', text: 'x' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'done', text: 'x' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'memo', target: 'ghost', text: 'x' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${R}/journal`, payload: { kind: 'memo', target: '../x.tex', text: 'x' } })).statusCode).toBe(400)
  })

  it('바깥에서 기록이 바뀌면 오래된 해시의 완료 요청은 일지도 건드리지 않는다', async () => {
    const url = `${R}/comments/note-kempe-chains`
    const added = (await app.inject({ method: 'POST', url, payload: { kind: '할 일', title: '노트', text: '오래된 해시 검증용 할 일' } })).json()
    const fresh = (await app.inject({ method: 'POST', url, payload: { kind: '메모', title: '노트', text: '바깥의 새 기록' } })).json()
    const before = (await app.inject({ method: 'GET', url: `${R}/journal` })).json()
    const res = await app.inject({ method: 'PATCH', url: `${url}/${added.entry.id}`, payload: { state: '끝냄', baseHash: added.hash } })
    expect(res.statusCode).toBe(409)
    expect(res.json().currentHash).toBe(fresh.hash)
    expect((await app.inject({ method: 'GET', url: `${R}/journal` })).json()).toEqual(before)
  })
})

describe('파일 감시', () => {
  it.skipIf(!watch)('바깥에서 노트를 고치면 저장소 기준 경로와 해시로 알린다', async () => {
    // 앞 테스트가 같은 폴더를 보던 감시를 닫는 것과 겹치지 않게 따로 만든 폴더를 본다.
    // chokidar는 한 프로세스 안에서 같은 경로의 감시 손잡이를 나눠 써서, 닫히는 감시와 새 감시가 겹치면 알림이 빠질 수 있다 (10/20 점검)
    const root = path.join(fs.mkdtempSync(path.join(tmp, 'watch-note-')), 'workbench')
    const file = path.join(root, 'notes/watch-check/note.md')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, '# 감시\n')
    const events: WorkbenchEvent[] = []
    const w = watchWorkbench('sample-research', root, (e) => events.push(e))
    await new Promise<void>((r) => w.on('ready', () => r()))
    await watchLive() // ready 뒤에도 macOS는 잠깐 변경을 전하지 않는다
    fs.appendFileSync(file, '에이전트가 더한 줄\n')
    try {
      await vi.waitFor(() => expect(events.some((e) => e.type === 'note')).toBe(true), { timeout: 15_000, interval: 50 })
    } finally { await w.close() }
    expect(events.find((e) => e.type === 'note')).toEqual({ type: 'note', research: 'sample-research', file: 'workbench/notes/watch-check/note.md', hash: hashOf('# 감시\n에이전트가 더한 줄\n') })
    fs.rmSync(path.dirname(root), { recursive: true })
  }, 30_000)
})

describe('서식 라이브러리', () => {
  const templates = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/shared-library')

  it('등록 창에 라이브러리 서식과 저장소 안 서식 후보가 나오고, 고른 순서대로 서식을 만든다', async () => {
    const lib = path.join(tmp, 'shared-library')
    fs.cpSync(templates, lib, { recursive: true })
    app.registry.setLibrary(lib)
    const listed = (await app.inject({ method: 'GET', url: '/api/library' })).json()
    expect(listed.preambles.map((p: { name: string; place: string }) => `${p.place}:${p.name}`)).toEqual(['first:base', 'last:notation', 'last:theorems'])

    // statements/ 폴더의 자기 서식에서 \Tr와 lemma를 이미 정의한 연구
    const alpha = path.join(tmp, 'alpha-like')
    fs.mkdirSync(path.join(alpha, '.git'), { recursive: true })
    fs.mkdirSync(path.join(alpha, 'statements'))
    fs.writeFileSync(path.join(alpha, 'statements/preamble.tex'), [
      '\\usepackage{amsmath,amssymb,amsthm}',
      '\\newtheorem*{lemma}{Lemma}',
      '\\newcommand{\\Tr}{\\operatorname{Tr}}',
      '\\newcommand{\\R}{\\mathbb{R}}',
      '\\newcommand{\\ICS}{\\Sigma}',
      '',
    ].join('\n'))
    const ins = (await app.inject({ method: 'POST', url: '/api/researches/inspect', payload: { path: alpha } })).json()
    expect(ins.repoPreambles).toEqual(['statements/preamble.tex'])

    const reg = await app.inject({ method: 'POST', url: '/api/researches', payload: {
      path: alpha, createWorkbench: true, title: 'Alpha 같은 연구',
      libraryPreambles: ['base', 'theorems', 'notation'], repoPreambles: ['statements/preamble.tex'],
    } })
    expect(reg.statusCode).toBe(200)
    const preamble = fs.readFileSync(path.join(alpha, 'workbench/preamble.tex'), 'utf8')
    const at = (s: string) => preamble.indexOf(s)
    expect(at('\\input{preamble/base.tex}')).toBeGreaterThan(-1)
    expect(at('\\input{preamble/base.tex}')).toBeLessThan(at('\\input{../statements/preamble.tex}'))
    expect(at('\\input{../statements/preamble.tex}')).toBeLessThan(at('\\input{preamble/notation.tex}'))
    expect(at('\\input{../statements/preamble.tex}')).toBeLessThan(at('\\input{preamble/theorems.tex}'))
  })

  it('없는 라이브러리 서식이나 저장소 밖 서식은 거부한다', async () => {
    const other = makeRepo('reject-me', false)
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: other, createWorkbench: true, libraryPreambles: ['ghost'] } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: other, createWorkbench: true, repoPreambles: ['../../etc/passwd'] } })).statusCode).toBe(400)
    expect(fs.existsSync(path.join(other, 'workbench'))).toBe(false)
  })

  it.skipIf(!hasLatex)('저장소 서식과 라이브러리가 같은 기호·환경을 정의해도 충돌 없이 컴파일된다 (저장소 쪽이 이긴다)', async () => {
    const rid = 'alpha-like'
    const file = 'workbench/notes/lib-check/main.tex'
    const root = path.join(tmp, 'alpha-like')
    fs.mkdirSync(path.join(root, 'workbench/notes/lib-check'), { recursive: true })
    fs.writeFileSync(path.join(root, 'workbench/notes/lib-check/note.yaml'), 'name: Library check\n')
    fs.writeFileSync(path.join(root, file), '\\section{Library check}\n\\begin{lemma}한글 보조정리: $\\Tr \\rho = 1$, $x \\in \\R$, $n \\in \\N$, $\\abs{x}$, $\\ICS$\\end{lemma}\n\\begin{theorem}번호 있는 정리.\\end{theorem}\n')
    const compiled = (await app.inject({ method: 'POST', url: `/api/researches/${rid}/manuscript/compile?ms=${encodeURIComponent(pathKeyOf(file))}` })).json()
    expect(compiled.problems).toEqual([])
    expect(compiled.ok).toBe(true)
  }, 60_000)

  it.skipIf(!hasLatex)('개념노트를 라이브러리 서식으로 컴파일해 PDF를 내준다 (라이브러리 저장소에는 아무것도 남기지 않는다)', async () => {
    const c = (await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title: 'Compile check', format: 'tex' } })).json()
    expect((await app.inject({ method: 'GET', url: `/api/library/notes/concept/${c.id}/pdf` })).statusCode).toBe(404)
    const compiled = (await app.inject({ method: 'POST', url: `/api/library/notes/concept/${c.id}/compile` })).json()
    expect(compiled.problems).toEqual([])
    expect(compiled).toMatchObject({ ok: true, hasPdf: true })
    const pdf = await app.inject({ method: 'GET', url: `/api/library/notes/concept/${c.id}/pdf` })
    expect(pdf.statusCode).toBe(200)
    expect(pdf.headers['content-type']).toContain('application/pdf')
    const lib = (await app.inject({ method: 'GET', url: '/api/library' })).json().path as string
    expect(fs.readdirSync(path.join(lib, 'concepts')).filter((f) => !f.endsWith('.tex'))).toEqual([])
  }, 60_000)

  it.skipIf(!hasLatex)('개념노트의 \\cite는 라이브러리 references.bib에서 찾아 끝에 참고문헌으로 붙인다', async () => {
    const lib = (await app.inject({ method: 'GET', url: '/api/library' })).json().path as string
    fs.writeFileSync(path.join(lib, 'references.bib'), '@article{exampleDischargingRules2022, title={Discharging rules for planar graphs of minimum degree five}, author={Example, Ada E. and Sample, Bea}, journal={J. Example Comb.}, volume={128}, pages={176402}, year={2022}}\n')
    const c = (await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title: 'Cite check', format: 'tex' } })).json()
    const n = (await app.inject({ method: 'GET', url: `/api/library/notes/concept/${c.id}` })).json()
    const content = `${n.content}\n출처: \\cite{exampleDischargingRules2022}.\n`
    expect((await app.inject({ method: 'PUT', url: `/api/library/notes/concept/${c.id}`, payload: { content, baseHash: n.hash } })).statusCode).toBe(200)
    const compiled = (await app.inject({ method: 'POST', url: `/api/library/notes/concept/${c.id}/compile` })).json()
    expect(compiled.problems).toEqual([])
    expect(compiled).toMatchObject({ ok: true, hasPdf: true, warnings: [] })
    const cfg = path.join(tmp, 'config')
    const bbl = fs.readFileSync(path.join(cfg, 'library-build', `concept-${c.id}`, 'main.bbl'), 'utf8')
    expect(bbl).toContain('Discharging rules')
  }, 90_000)
})

describe('화면 설정', () => {
  it('바꾼 항목만 합쳐 config.yaml에 남기고, 고를 수 없는 값은 무시한다', async () => {
    const configDir = path.join(tmp, 'config-ui')
    const a = buildApp({ configDir })
    expect((await a.inject({ method: 'GET', url: '/api/settings' })).json().ui).toMatchObject({ theme: 'system', fontSize: 'normal', editorSize: 12.5 })
    const put = await a.inject({ method: 'PUT', url: '/api/settings', headers: { 'x-rw-screen': '1' }, payload: { ui: { theme: 'dark', editorSize: 14, accent: 'neon', density: 'compact', makeTable: 'csv', makeReport: 'docx' } } })
    expect(put.json().ui).toMatchObject({ theme: 'dark', editorSize: 14, accent: 'mono', density: 'compact', fontSize: 'normal' })
    await a.close()

    // 다시 켜도 남아 있다
    const b = buildApp({ configDir })
    expect((await b.inject({ method: 'GET', url: '/api/settings' })).json().ui).toMatchObject({ theme: 'dark', editorSize: 14, density: 'compact', makeTable: 'csv', makeReport: 'auto' })
    expect(fs.readFileSync(path.join(configDir, 'config.yaml'), 'utf8')).toMatch(/ui:\n(?:\s+\w+: .*\n)*?\s+theme: dark/)
    await b.close()
  })

  it('배치는 보낸 화면 종류만 바꾸고 다른 종류의 저장된 배치는 남긴다 (12/7)', async () => {
    const a = buildApp({ configDir: path.join(tmp, 'config-layouts') })
    const home = [{ id: 'projects', x: 0, y: 0, w: 4, h: 3 }]
    const project = [{ id: 'intro', x: 0, y: 0, w: 2, h: 2 }]
    // 한 창이 홈 배치를 저장하고, 설정을 읽기 전의 다른 창이 프로젝트 배치만 보낸다
    await a.inject({ method: 'PUT', url: '/api/settings', headers: { 'x-rw-screen': '1' }, payload: { ui: { layoutPatch: { home } } } })
    const put = await a.inject({ method: 'PUT', url: '/api/settings', headers: { 'x-rw-screen': '1' }, payload: { ui: { layoutPatch: { project } } } })
    expect(put.json().ui.layouts).toEqual({ home, project })
    const reset = await a.inject({ method: 'PUT', url: '/api/settings', headers: { 'x-rw-screen': '1' }, payload: { ui: { layoutPatch: { project: null } } } })
    expect(reset.json().ui.layouts).toEqual({ home })
    await a.close()
  })
})

describe('컴파일 성공 판단', () => {
  const err = { file: 'blocks/x.tex', line: 3, message: 'Undefined control sequence.', inBlock: true }
  it('새 PDF를 쓰고 오류가 없으면 성공 (latexmk가 max_repeat로 실패 코드를 내도)', () => {
    expect(judgeCompile({ hasPdf: true, fresh: true, exitCode: 12, problems: [] })).toEqual({ ok: true, problems: [] })
  })
  it('원고가 그대로라 latexmk가 건너뛰고 정상 종료하면, 있는 PDF가 최신이므로 성공', () => {
    expect(judgeCompile({ hasPdf: true, fresh: false, exitCode: 0, problems: [] })).toEqual({ ok: true, problems: [] })
  })
  it('PDF를 새로 쓰지 못하고 실패 코드면 실패로 알린다', () => {
    const r = judgeCompile({ hasPdf: true, fresh: false, exitCode: 12, problems: [] })
    expect(r.ok).toBe(false)
    expect(r.problems[0]!.message).toMatch(/PDF를 새로 만들지 못했습니다/)
    expect(judgeCompile({ hasPdf: false, fresh: false, exitCode: -1, problems: [] }).problems[0]!.message).toMatch(/latexmk를 실행하지 못했습니다/)
    // 시간 한도로 멈춘 컴파일은 TeX가 없다는 안내가 아니라 멈췄다고 알린다 (TeX가 있는데 설치하라고 하던 것)
    const stopped = judgeCompile({ hasPdf: false, fresh: false, exitCode: COMPILE_STOPPED, problems: [] }).problems[0]!.message
    expect(stopped).toMatch(/끝나지 않아 멈췄습니다/)
    expect(stopped).not.toMatch(/설치/)
  })
  it('LaTeX 오류가 있으면 PDF가 있어도 실패이고 오류를 그대로 돌려준다', () => {
    expect(judgeCompile({ hasPdf: true, fresh: false, exitCode: 0, problems: [err] })).toEqual({ ok: false, problems: [err] })
  })
})
