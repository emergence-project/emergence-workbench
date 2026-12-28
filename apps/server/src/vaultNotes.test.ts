import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { conceptFileFor, scanConceptFiles } from './conceptFiles.js'
import { libraryPart } from './libraryWatch.js'

const sample = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../fixtures/sample-research')
const note = (title: string) => `---\ntitle: ${title}\n---\n# ${title}\n\nA sentence that is long enough to count as real prose for this note.\n`

/** 옵시디언 볼트를 라이브러리로 (명세 86 PR 2, 86-2): 하위 폴더 · 아무 이름의 노트를 경로 id로 읽는다 */
describe('볼트 아무 위치의 개념노트', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const put = (rel: string, text = note(path.basename(rel, '.md'))) => {
    fs.mkdirSync(path.dirname(path.join(lib, rel)), { recursive: true })
    fs.writeFileSync(path.join(lib, rel), text)
  }

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-vault-'))
    lib = path.join(tmp, 'vault')
    put('concepts/alpha.md', note('Alpha'))
    put('topology/Lie group.md', note('Lie group'))
    put('Graph.md', note('Graph'))
    // 읽지 않는 것: 맨 위 안내 파일, 앱 폴더(문헌노트 · 옛 기록 · 그림 첨부 · 옆 메모, 12/12 사용자 「다섯 곳 빼기」), 점 폴더, 다른 저장소
    for (const f of ['README.md', 'AGENTS.md', 'CLAUDE.md', 'INTERFACES.md', 'papers/smith2020.md', 'comments/old.md', 'workbench/old.md', 'concepts/attachments/pic.md',
      'topology/Lie group.memo.md', 'concepts/README.md', '.obsidian/x.md', '.workbench/comments/concept-alpha.md', 'study/x.md', 'preamble/x.md', 'other-repo/n.md']) put(f)
    fs.mkdirSync(path.join(lib, 'other-repo', '.git'))
    // 볼트 안에 둔 프로젝트 폴더(등록함)의 노트도 개념노트가 아니다
    const proj = path.join(lib, 'EW', 'project-1')
    fs.cpSync(sample, proj, { recursive: true, filter: (src) => !src.includes('.build') })
    put('EW/project-1/notes-by-hand.md')
    put('EW/shared idea.md', note('Shared idea'))

    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
    const reg = await app.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })
    expect(reg.statusCode, reg.body).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('하위 폴더 · 공백 · 맨 위 노트를 경로 id로 읽고, 앱 폴더 · 다른 저장소 · 프로젝트 폴더는 읽지 않는다', async () => {
    const lib2 = (await app.inject({ url: '/api/library' })).json()
    const ids = lib2.notes.filter((n: { kind: string; format: string }) => n.kind === 'concept' && n.format === 'md').map((n: { id: string }) => n.id).sort()
    expect(ids).toEqual(['EW/shared idea', 'Graph', 'alpha', 'topology/Lie group'])
  })

  it('경로 id로 노트를 열고, 노트 파일 경로를 돌려준다', async () => {
    const r = await app.inject({ url: `/api/concepts/${encodeURIComponent('topology/Lie group')}` })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ id: 'topology/Lie group', file: 'topology/Lie group.md', meta: { title: 'Lie group' } })
    const legacy = (await app.inject({ url: '/api/concepts/alpha' })).json()
    expect(legacy.file).toBe('concepts/alpha.md')
    // 라이브러리 밖이나 숨김 경로는 id가 아니다
    for (const bad of ['../secret', '.obsidian/x', 'topology/../../x']) expect((await app.inject({ url: `/api/concepts/${encodeURIComponent(bad)}` })).statusCode, bad).toBe(400)
  })

  it('맨 위 운영 문서는 옛 주소(id)로도 개념노트로 열지 않고, 감시도 알리지 않는다', async () => {
    for (const id of ['AGENTS', 'INTERFACES']) {
      expect((await app.inject({ url: `/api/concepts/${id}` })).statusCode, id).toBe(404)
      expect(libraryPart(lib, path.join(lib, `${id}.md`)), id).toBeNull()
    }
  })

  describe('운영 문서 (12/28)', () => {
    const docsYaml = () => path.join(lib, '.workbench/docs.yaml')
    const set = (file: string, on: boolean) => app.inject({ method: 'PUT', url: '/api/library/docs', payload: { file, on } })
    const names = (xs: { file: string }[]) => xs.map((x) => x.file)
    const conceptIds = async (): Promise<string[]> => (await app.inject({ url: '/api/concepts/list?limit=100' })).json().items.map((n: { id: string }) => n.id)

    it('맨 위의 다른 글을 운영 문서로 정하면 개념노트에서 빠지고, 빼면 돌아온다. 목록 파일의 모르는 칸은 남긴다', async () => {
      put('우리 약속.md', note('우리 약속'))
      put('.workbench/docs.yaml', '# 내 메모\nother: 1\n')
      try {
        const first = (await app.inject({ url: '/api/library/docs' })).json()
        expect(names(first.docs)).toEqual(['README.md', 'AGENTS.md', 'CLAUDE.md', 'INTERFACES.md'])
        expect(names(first.others)).toEqual(expect.arrayContaining(['Graph.md', '우리 약속.md']))
        expect(await conceptIds()).toContain('Graph')
        for (const f of ['Graph.md', '우리 약속.md']) expect((await set(f, true)).statusCode).toBe(200)
        const ids = await conceptIds()
        expect(ids).not.toContain('Graph')
        expect(ids).not.toContain('우리 약속')
        expect(ids).toContain('alpha')
        for (const id of ['Graph', '우리 약속']) expect((await app.inject({ url: `/api/concepts/${encodeURIComponent(id)}` })).statusCode, id).toBe(404)
        expect(fs.readFileSync(docsYaml(), 'utf8')).toMatch(/# 내 메모\nother: 1\n/)
        expect(libraryPart(lib, docsYaml())).toBe('concepts')
        for (const f of ['Graph.md', '우리 약속.md']) expect((await set(f, false)).statusCode).toBe(200)
        expect(await conceptIds()).toEqual(expect.arrayContaining(['Graph', '우리 약속']))
      } finally { fs.rmSync(docsYaml(), { force: true }); fs.rmSync(path.join(lib, '우리 약속.md')) }
    })

    it('읽은 뒤 바뀌었으면 저장하지 않고, 개념노트와 라이브러리 밖의 글은 열지 않는다', async () => {
      const url = '/api/library/docs/INTERFACES.md', { text, hash } = (await app.inject({ url })).json()
      expect((await app.inject({ method: 'PUT', url, payload: { text: `${text}\n한 줄\n`, baseHash: hash } })).statusCode).toBe(200)
      expect(fs.readFileSync(path.join(lib, 'INTERFACES.md'), 'utf8')).toBe(`${text}\n한 줄\n`)
      const late = await app.inject({ method: 'PUT', url, payload: { text: '덮어쓰기', baseHash: hash } })
      expect(late.statusCode).toBe(409)
      expect(late.json().currentHash).toBeTruthy()
      for (const f of ['Graph.md', '../config/config.yaml', 'none.md']) expect((await app.inject({ url: `/api/library/docs/${encodeURIComponent(f)}` })).statusCode, f).toBe(404)
      const out = path.join(tmp, 'outside.md')
      fs.writeFileSync(out, '밖')
      fs.rmSync(path.join(lib, 'CLAUDE.md')); fs.symlinkSync(out, path.join(lib, 'CLAUDE.md'))
      try { expect((await app.inject({ url: '/api/library/docs/CLAUDE.md' })).statusCode).toBe(403) } finally { fs.rmSync(path.join(lib, 'CLAUDE.md')); put('CLAUDE.md') }
    })

    it('늘 운영 문서인 넷은 빼지 못하고, 읽을 수 없는 목록은 덮어쓰지 않는다', async () => {
      expect((await set('README.md', false)).statusCode).toBe(400)
      expect((await set('없는 글.md', true)).statusCode).toBe(404)
      put('.workbench/docs.yaml', 'docs: [a\n')
      try {
        expect((await set('Graph.md', true)).statusCode).toBe(409)
        expect(fs.readFileSync(docsYaml(), 'utf8')).toBe('docs: [a\n')
      } finally { fs.rmSync(docsYaml()) }
    })
  })

  it('예전 id는 concepts/가 먼저이고, 맨 위의 같은 이름은 읽지 않고 알린다', () => {
    expect(conceptFileFor(lib, 'Graph')).toBe(path.join(lib, 'Graph.md'))
    put('concepts/Graph.md', note('Graph 2'))
    try {
      expect(conceptFileFor(lib, 'Graph')).toBe(path.join(lib, 'concepts', 'Graph.md'))
      const scan = scanConceptFiles(lib)
      expect(scan.notes.find((n) => n.id === 'Graph')?.rel).toBe('concepts/Graph.md')
      expect(scan.unread).toContain('Graph.md')
    } finally { fs.rmSync(path.join(lib, 'concepts', 'Graph.md')) }
  })

  it('파일 감시: 앱 폴더 밖의 .md는 개념노트 바뀜으로 알린다', () => {
    expect(libraryPart(lib, path.join(lib, 'topology/Lie group.md'))).toBe('concepts')
    expect(libraryPart(lib, path.join(lib, 'Graph.md'))).toBe('concepts')
    expect(libraryPart(lib, path.join(lib, 'README.md'))).toBeNull()
    expect(libraryPart(lib, path.join(lib, 'study/x.md'))).toBeNull()
    expect(libraryPart(lib, path.join(lib, 'topology/pic.png'))).toBeNull()
    expect(libraryPart(lib, path.join(lib, '.obsidian/x.md'))).toBeNull()
  })
})
