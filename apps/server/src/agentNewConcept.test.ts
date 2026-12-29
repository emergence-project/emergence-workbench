// 에이전트가 만드는 새 개념노트 (MCP concept_new, 12/25 피드백 「MCP concept_edit」): 빈 틀 · 겹친 이름 거절 · 수정 검토
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CONCEPT_TEMPLATE } from '@rw/core'
import { buildApp } from './app.js'

describe('새 개념노트 (concept_new)', () => {
  let tmp: string, lib: string, app: ReturnType<typeof buildApp>
  const concepts = () => fs.readdirSync(path.join(lib, 'concepts')).sort()
  const get = async (url: string) => (await app.inject({ method: 'GET', url })).json()
  const make = (title: string) => app.inject({ method: 'POST', url: '/api/agent-edits/new-concept', payload: { title, agent: 'claude' } })

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-new-concept-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'subjects.yaml'), 'machine-learning: { name: Machine learning }\n')
    fs.writeFileSync(path.join(lib, 'concepts', 'Gradient descent.md'), '---\ntitle: Gradient descent\naliases: [경사 하강법]\nsubjects: []\n---\n# Gradient descent\n\nText.\n')
    fs.mkdirSync(path.join(tmp, 'config'))
    fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentCommits: false })
  })
  afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('제목을 파일 이름으로 쓰는 빈 틀을 만들고, 틀을 수정 검토에 올린다. 되돌리면 제목만 남는다', async () => {
    const r = await make('  Loss   function ')
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ ok: true, id: 'concepts/Loss function', key: 'concept:concepts/Loss function' })
    expect(concepts()).toEqual(['Gradient descent.md', 'Loss function.md'])
    const c = await get('/api/concepts/concepts%2FLoss%20function')
    expect(c.hash).toBe(r.json().hash)
    expect(c.meta).toMatchObject({ title: 'Loss function', subjects: [], aliases: [] })
    expect(c.body).toBe(`# Loss function\n\n${CONCEPT_TEMPLATE}`)
    // 상태는 손으로 적지 않는다 (라이브러리 규칙)
    expect(fs.readFileSync(path.join(lib, 'concepts', 'Loss function.md'), 'utf8')).not.toMatch(/^status:/m)
    const v = (await get('/api/agent-edits/review?key=concept:concepts%2FLoss%20function')).review
    expect(v.hunks.length).toBe(r.json().changes)
    expect(v.hunks.length).toBeGreaterThan(0)
    expect(v.hunks.map((h: { current: string }) => h.current).join('\n')).toContain('## Definition')
    expect(v.hunks.map((h: { base: string }) => h.base).join('')).not.toContain('## Definition')
    expect(JSON.stringify(v)).toContain('빈 틀로 만들었습니다')
    // 틀을 모두 되돌리면 검토가 닫히고, 노트는 제목 줄만 남는다 (파일은 지우지 않는다)
    let now = v
    while (now) now = (await app.inject({ method: 'POST', url: '/api/agent-edits/review', payload: { key: 'concept:concepts/Loss function', hash: now.hash, hunk: now.hunks[0].id, action: 'revert' } })).json().review
    expect((await get('/api/concepts/concepts%2FLoss%20function')).body.trim()).toBe('# Loss function')
    // 다시 만들려 하면 이제 이름이 겹친다
    expect((await make('Loss function')).statusCode).toBe(409)
  })

  it('라이브러리에 제 틀이 있으면 그 글로 만들고, 비었으면 기본 틀이다 (명세 171)', async () => {
    const own = path.join(lib, '.workbench', 'concept-template.md'), text = '## 주장\n\n(한 줄로)\n\n## 근거\n\n- \n\n## 반론\n'
    const body = async (title: string) => { expect((await make(title)).statusCode).toBe(200); return (await get(`/api/concepts/${encodeURIComponent(`concepts/${title}`)}`)).body }
    fs.mkdirSync(path.dirname(own), { recursive: true })
    fs.writeFileSync(own, `---\ntitle: x\n---\n${text}`)
    expect((await get('/api/concepts/template')).text).toBe(text)
    expect(await body('Silver trade')).toBe(`# Silver trade\n\n${text}`)
    // 틀은 수정 검토에 보인다: 기준판에는 제목 줄만 있다
    const v = (await get('/api/agent-edits/review?key=concept:concepts%2FSilver%20trade')).review
    expect(v.hunks.map((h: { base: string }) => h.base).join('')).not.toContain('## 주장')
    fs.writeFileSync(own, ' \n')
    expect(await body('Tribute trade')).toBe(`# Tribute trade\n\n${CONCEPT_TEMPLATE}`)
    // 이미 있는 노트는 그대로다
    expect((await get('/api/concepts/concepts%2FSilver%20trade')).body).toBe(`# Silver trade\n\n${text}`)
  })

  it('같은 제목 · 다른 이름 · 대소문자만 다른 이름의 노트가 있으면 만들지 않고 그 노트를 알린다', async () => {
    for (const title of ['Gradient descent', '경사 하강법', 'gradient descent']) {
      const r = await make(title)
      expect(r.statusCode, title).toBe(409)
      expect(r.json().error, title).toContain('Gradient descent')
    }
    // 호환 글자(전각)도 같은 이름이다 (NFKC)
    const wide = await make('ｇradient descent')
    expect(wide.statusCode).toBe(409); expect(wide.json().error).toContain('Gradient descent')
    expect((await make('   ')).statusCode).toBe(400)
    expect(concepts()).toEqual(['Gradient descent.md'])
    expect((await get('/api/agent-edits?scope=library')).reviews).toEqual([])
  })

  it('노트가 될 수 없는 파일 이름(.memo로 끝남 · README)은 400으로 거절하고 아무것도 만들지 않는다', async () => {
    for (const title of ['Gradient descent.memo', 'Loss.MEMO', 'README', 'readme', 'ＲＥＡＤＭＥ']) {
      const r = await make(title)
      expect(r.statusCode, title).toBe(400)
      expect(r.json().error, title).toMatch(/\.memo|README/)
    }
    expect(concepts()).toEqual(['Gradient descent.md'])
    expect((await get('/api/agent-edits?scope=library')).reviews).toEqual([])
  })

  it('링크 글로 풀지 않는다: `.md` · `#` · `/`가 든 제목을 다른 노트의 이름으로 잘못 알리지 않는다', async () => {
    for (const title of ['Gradient descent.md', 'Gradient descent#step', 'Optimizer/Gradient descent']) {
      const r = await make(title)
      expect(r.statusCode, title).toBe(200)
    }
    expect(concepts()).toEqual(['Gradient descent-md.md', 'Gradient descent-step.md', 'Gradient descent.md', 'Optimizer-Gradient descent.md'].sort())
  })

  it('색인에 없는 같은 파일(대소문자만 다름 · 옛 .tex)이 있으면 그 파일 이름을 알린다', async () => {
    fs.writeFileSync(path.join(lib, 'concepts', 'loss function.tex'), '% old\n')
    const r = await make('Loss function')
    expect(r.statusCode).toBe(409)
    expect(r.json().error).toContain('concepts/Loss function')
  })
})
