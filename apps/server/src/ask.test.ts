import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { appendAnswer, askPrompt, claudeClassifierRunner, claudeEnv, claudeExecutable, claudeInstalled, claudeRunner, isNewer, pathDirs, withPath, type AskRunner, claudeTooOld } from './ask.js'
import { addComment, readComments } from './comments.js'
import { app, makeRepo, R, tmp, useSampleApp } from './testkit.js'

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }))
vi.mock('node:child_process', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  spawn: spawnMock,
}))

useSampleApp()

const at = new Date(2026, 9, 3, 14, 30)
const rulesHeading = '이 연구 저장소의 규칙 (AGENTS.md · CLAUDE.md). 답할 때 기호·용어·근거·지어내지 않기 같은 규칙을 따른다. 파일을 고치지 말라는 아래 지침이 이 규칙보다 앞선다.'

describe('노트 질문의 답에 연구 저장소 규칙을 준다', () => {
  const agents = '내용을 지어내지 않는다. 이 연구에서 에너지는 E로 쓴다.\n'
  const maxBytes = 32 * 1024
  it.each([
    { name: 'missing', files: {}, expected: [] },
    { name: 'agents', files: { 'AGENTS.md': agents }, expected: [agents] },
    { name: 'alias', files: { 'AGENTS.md': agents, 'CLAUDE.md': '\n@AGENTS.md\n' }, expected: [agents] },
    { name: 'truncated', files: { 'AGENTS.md': agents, 'CLAUDE.md': '한'.repeat(30_000) + 'OMITTED_END' }, expected: [agents, '한'.repeat(Math.floor((maxBytes - Buffer.byteLength(agents)) / 3))] },
  ])('규칙 $name: 답하는 Claude가 받는 프롬프트', async ({ name, files, expected }) => {
    const repo = makeRepo(`ask-rules-${name}`)
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(repo, file), text!)
    const ask = vi.fn<AskRunner>().mockResolvedValue('근거에 따른 답입니다.')
    const a = buildApp({ configDir: path.join(tmp, `config-ask-rules-${name}`), ask })
    try {
      const rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json().id as string
      const R = `/api/researches/${rid}/comments/note-rules`
      const id = (await a.inject({ method: 'POST', url: R, payload: { kind: '질문', title: '규칙 질문', text: '에너지 기호는?' } })).json().entry.id
      expect((await a.inject({ method: 'POST', url: `${R}/${id}/answer` })).statusCode).toBe(200)
      expect(ask).toHaveBeenCalledTimes(1)
      const { cwd, prompt } = ask.mock.calls[0]![0]
      expect(cwd).toBe(repo)
      if (!expected.length) {
        expect(prompt).not.toContain(rulesHeading)
        expect(prompt).not.toContain('--- AGENTS.md ---')
        expect(prompt).not.toContain('--- CLAUDE.md ---')
      } else {
        expect(prompt).toContain(`${rulesHeading}\n--- AGENTS.md ---\n${agents}`)
        expect(prompt.indexOf(rulesHeading)).toBeLessThan(prompt.indexOf('질문:\n에너지 기호는?'))
        expect(prompt.split(agents)).toHaveLength(2)
        if (name === 'truncated') {
          const body = expected[1]!
          expect(prompt).toContain(`--- CLAUDE.md ---\n${body}\n(잘림: CLAUDE.md)`)
          const included = prompt.split('--- CLAUDE.md ---\n')[1]!.split('\n(잘림: CLAUDE.md)')[0]!
          expect(Buffer.byteLength(agents + included)).toBeLessThanOrEqual(maxBytes)
          expect(prompt).not.toContain('OMITTED_END')
          expect(prompt).not.toContain('\uFFFD')
          expect(prompt).toContain('질문:\n에너지 기호는?')
          expect(prompt).toContain('파일은 고치지 않습니다. 답 글만 출력합니다.')
        } else {
          expect(prompt).not.toContain('--- CLAUDE.md ---')
          expect(prompt).not.toContain('(잘림:')
        }
      }
    } finally { await a.close() }
  })

  it('읽을 때 이미 잘린 규칙에도 잘림 표시를 붙인다', () => {
    const root = path.join(makeRepo('ask-rules-reader-truncated'), 'workbench')
    const { entry } = addComment(root, 'note-rules', { kind: '질문', title: '규칙 질문', text: '왜?' }, at)
    const prompt = askPrompt(readComments(root, 'note-rules'), entry.id, { repo: '/r', rules: [{ file: 'AGENTS.md', text: '앞부분', truncated: true }] })
    expect(prompt).toContain('--- AGENTS.md ---\n앞부분\n(잘림: AGENTS.md)')
  })
})

describe('Claude 실행 옵션', () => {
  it.each([
    { runner: claudeRunner, args: ['--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep'] },
    { runner: claudeClassifierRunner, args: ['--model', 'haiku', '--tools', ''] },
  ])('가짜 프로세스로 도구와 모델 옵션을 확인한다: $args', async ({ runner, args }) => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { end: vi.fn(), on: vi.fn() }, kill: vi.fn(),
    })
    spawnMock.mockClear().mockReturnValueOnce(child)
    const result = runner({ cwd: '/test/research', prompt: '분류할 기록' })
    child.stdout.emit('data', Buffer.from('  분류 결과\n'))
    child.emit('close', 0)
    await expect(result).resolves.toBe('분류 결과')
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(spawnMock).toHaveBeenCalledWith(expect.any(String), ['-p', '--output-format', 'text', '--setting-sources', 'user', '--strict-mcp-config', ...args], expect.objectContaining({ cwd: '/test/research', stdio: ['pipe', 'pipe', 'pipe'] }))
    expect(child.stdin.end).toHaveBeenCalledWith('분류할 기록')
  })
})

describe('에이전트 대화가 띄울 Claude Code', () => {
  const noPackage = () => { throw new Error('not found') }
  it('격리의 벽에 필요한 것보다 옛 Claude Code를 가린다. SDK에 든 것이거나 버전을 모르면 옛것으로 보지 않는다', () => {
    expect(claudeTooOld('/x/claude', () => '2.1.280 (Claude Code)')).toBe('2.1.280')
    for (const v of ['2.1.281 (Claude Code)', '2.2.0 (Claude Code)', undefined]) expect(claudeTooOld('/x/claude', () => v)).toBeUndefined()
  })
  it('SDK의 플랫폼 패키지가 있으면 그것을 쓴다', () => {
    vi.stubEnv('RW_CLAUDE_BIN', '')
    expect(claudeExecutable(() => '/x/package.json')).toBeUndefined()
    vi.unstubAllEnvs()
  })
  it('SDK에 든 것보다 PATH의 claude가 새것이면 그것을 쓴다 (새 모델 · 스킬이 바로 보이게)', () => {
    const dir = path.join(tmp, 'claude-new')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'claude'), '#!/bin/sh\n', { mode: 0o755 })
    vi.stubEnv('RW_CLAUDE_BIN', '')
    vi.stubEnv('PATH', dir)
    const real = createRequire(import.meta.url).resolve
    const resolve = (id: string) => id.endsWith('/package.json') ? '/x/package.json' : real(id)
    expect(claudeExecutable(resolve, () => '99.0.0 (Claude Code)')).toBe(path.join(dir, 'claude'))
    expect(claudeExecutable(resolve, () => '0.0.1 (Claude Code)')).toBeUndefined()
    expect(claudeExecutable(resolve, () => undefined)).toBeUndefined()
    vi.unstubAllEnvs()
    expect(isNewer('2.1.328 (Claude Code)', '2.1.291')).toBe(true)
    expect(isNewer('2.1.291', '2.1.291')).toBe(false)
    expect(isNewer('2.2.0', undefined)).toBe(false)
  })
  it('묶은 앱(패키지 없음)은 PATH에서 claude를 찾는다', () => {
    const dir = path.join(tmp, 'claude-bin')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'claude'), '#!/bin/sh\n', { mode: 0o755 })
    vi.stubEnv('RW_CLAUDE_BIN', '')
    vi.stubEnv('PATH', `/nowhere:${dir}`)
    expect(claudeExecutable(noPackage)).toBe(path.join(dir, 'claude'))
    vi.unstubAllEnvs()
  })
  it('쓸 수 있나: SDK에 든 것이나 PATH의 claude가 있으면 (설치 파일로 깐 앱은 깔아야 한다)', () => {
    vi.stubEnv('RW_CLAUDE_BIN', '')
    expect(claudeInstalled(() => '/x/package.json')).toBe(true)
    vi.stubEnv('PATH', path.join(tmp, 'claude-bin'))
    expect(claudeInstalled(noPackage)).toBe(true)
    vi.unstubAllEnvs()
  })
  it('RW_CLAUDE_BIN이 먼저다', () => {
    vi.stubEnv('RW_CLAUDE_BIN', '/opt/claude')
    expect(claudeExecutable(noPackage)).toBe('/opt/claude')
    vi.unstubAllEnvs()
  })
  it('PATH는 이 OS의 구분자로 나누고 잇는다 · 대소문자만 다른 Path는 하나로 (윈도우)', () => {
    expect(pathDirs({ PATH: ['/a', '', '/b'].join(path.delimiter) })).toEqual(['/a', '/b'])
    expect(pathDirs({ Path: ['/c', '/d'].join(path.delimiter) })).toEqual(['/c', '/d'])
    const env = withPath({ Path: '/old', HOME: '/h' }, ['/a', '/b', '/a'])
    expect(env).toEqual({ HOME: '/h', PATH: ['/a', '/b'].join(path.delimiter) })
    expect(pathDirs(claudeEnv('win32')).some((d) => d.endsWith(path.join('.local', 'bin')))).toBe(true)
  })
})

describe('PDF 질문에 Claude가 답하기', () => {
  it('답은 그 질문 아래, 다음 코멘트 앞에 끼우고 상태를 답함으로 바꾼다', () => {
    const root = path.join(makeRepo('ask-unit'), 'workbench')
    addComment(root, 'paper-x', { kind: '질문', title: '자료 x.pdf', source: 'x.pdf', page: 4, quote: 'the bound', text: '왜 이 상한인가?' }, at)
    addComment(root, 'paper-x', { kind: '코멘트', title: '자료 x.pdf', page: 5, text: '나중에 볼 것' }, at)
    const f = readComments(root, 'paper-x')
    const q = f.comments[0]!
    const prompt = askPrompt(f, q.id, { repo: '/r', file: 'workbench/materials/x.pdf' })
    expect(prompt).toContain('- 파일: workbench/materials/x.pdf')
    expect(prompt).toContain('- 위치: 4쪽')
    expect(prompt).toContain('- 고른 글: "the bound"')
    expect(prompt).toContain('질문:\n왜 이 상한인가?')

    const after = appendAnswer(root, 'paper-x', q.id, 'claude', '식 (3) 때문입니다.\n## 머리처럼 보이는 줄', at)
    expect(after.comments.map((c) => [c.kind, c.state, c.answers.length])).toEqual([['질문', '답함', 1], ['메모', null, 0]])
    expect(after.comments[0]!.answers[0]).toEqual({ by: 'claude', at: '2026-10-03 14:30', body: '식 (3) 때문입니다.\n\\## 머리처럼 보이는 줄' })
    expect(after.comments[1]!.body).toBe('나중에 볼 것')
  })

  it('앱에서 질문을 넘기면 연구 저장소에서 Claude를 돌려 답을 덧붙인다', async () => {
    const repo = makeRepo('ask-route')
    const calls: { cwd: string; prompt: string }[] = []
    const ask: AskRunner = async (job) => { calls.push(job); return '논문 4쪽의 정리 2에서 나옵니다.' }
    const a = buildApp({ configDir: path.join(tmp, 'config-ask'), ask })
    const reg = await a.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })
    const rid = reg.json().id as string
    const R = `/api/researches/${rid}`
    fs.mkdirSync(path.join(repo, 'workbench/materials'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/materials/x.pdf'), '%PDF-1.4')
    const add = await a.inject({ method: 'POST', url: `${R}/comments/paper-x`, payload: { kind: '질문', title: '자료 x.pdf', source: 'x.pdf', page: 4, text: '왜?' } })
    const id = add.json().entry.id

    const res = await a.inject({ method: 'POST', url: `${R}/comments/paper-x/${id}/answer` })
    expect(res.statusCode).toBe(200)
    expect(res.json().comments[0]).toMatchObject({ state: '답함', answers: [{ by: 'claude', body: '논문 4쪽의 정리 2에서 나옵니다.' }] })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.cwd).toBe(repo)
    expect(calls[0]!.prompt).toContain('- 파일: workbench/materials/x.pdf')
    expect((await a.inject({ method: 'POST', url: `${R}/comments/paper-x/c-nope/answer` })).statusCode).toBe(404)

    // 노트에서 고른 글로 남긴 부탁: 노트 본문 파일을 가리키고, 노트용 지침을 준다
    const nf = 'workbench/notes/kempe-chains/main.tex'
    const b = await a.inject({ method: 'POST', url: `${R}/comments/note-kempe-chains`, payload: { kind: '질문', title: '노트', source: nf, quote: 'x = y', text: '검산해 줘' } })
    expect((await a.inject({ method: 'POST', url: `${R}/comments/note-kempe-chains/${b.json().entry.id}/answer` })).statusCode).toBe(200)
    expect(calls[1]!.prompt).toContain(`- 파일: ${nf} (이 폴더 기준)`)
    expect(calls[1]!.prompt).toContain('자기 노트를 읽다가 남긴 질문이나 부탁')
    await a.close()
  })
})

describe('답에 든 고침을 노트에 적용하기', () => {
  it('노트 질문의 지침에 before/after 형식을 주고, 누르면 그 글만 바꾼다', async () => {
    const repo = makeRepo('ask-fix')
    const note = path.join(repo, 'workbench/notes/fix/note.md')
    fs.mkdirSync(path.dirname(note), { recursive: true })
    fs.writeFileSync(note, '---\ntitle: 고칠 노트\n---\n## 정의\n\n에너지는 $E = mc^3$ 이다.\n\n다른 줄.\n')
    const ask: AskRunner = async () => '지수가 틀렸습니다.\n\n```before\n## 정의\n\n에너지는 $E = mc^3$ 이다.\n```\n\n```after\n## 정의\n\n에너지는 $E = mc^2$ 이다.\n```'
    const a = buildApp({ configDir: path.join(tmp, 'config-ask-fix'), ask })
    const rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json().id as string
    const R = `/api/researches/${rid}/comments/note-fix`
    const id = (await a.inject({ method: 'POST', url: R, payload: { kind: '질문', title: '고칠 노트', source: 'workbench/notes/fix/note.md', quote: 'E = mc^3', text: '지수를 고쳐 줘' } })).json().entry.id
    const root = path.join(repo, 'workbench')
    expect(askPrompt(readComments(root, 'note-fix'), id, { repo })).toContain('```before')
    const answered = (await a.inject({ method: 'POST', url: `${R}/${id}/answer` })).json()
    expect(answered.comments[0].answers[0].body).toContain('\\## 정의')

    const stale = await a.inject({ method: 'POST', url: `${R}/${id}/apply`, payload: { answer: 0, baseHash: 'old' } })
    expect(stale.statusCode).toBe(409)
    const res = await a.inject({ method: 'POST', url: `${R}/${id}/apply`, payload: { answer: 0, baseHash: answered.hash } })
    expect(res.statusCode).toBe(200)
    expect(fs.readFileSync(note, 'utf8')).toBe('---\ntitle: 고칠 노트\n---\n## 정의\n\n에너지는 $E = mc^2$ 이다.\n\n다른 줄.\n')
    expect(res.json().comments[0].answers.map((x: { by: string }) => x.by)).toEqual(['claude', '앱'])
    expect(res.json().comments[0].state).toBe('끝냄')
    const again = await a.inject({ method: 'POST', url: `${R}/${id}/apply`, payload: { answer: 0, baseHash: res.json().hash } })
    expect(again.statusCode).toBe(409)
  })

  it('노트가 그사이 바뀌어 바꿀 글이 없으면 아무것도 쓰지 않는다', async () => {
    const repo = makeRepo('ask-fix-stale')
    const note = path.join(repo, 'workbench/notes/s/note.md')
    fs.mkdirSync(path.dirname(note), { recursive: true })
    fs.writeFileSync(note, 'a b c\n')
    const ask: AskRunner = async () => '```before\nx\n```\n```after\ny\n```'
    const a = buildApp({ configDir: path.join(tmp, 'config-ask-fix-stale'), ask })
    const rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json().id as string
    const R = `/api/researches/${rid}/comments/note-s`
    const id = (await a.inject({ method: 'POST', url: R, payload: { kind: '질문', title: 's', source: 'workbench/notes/s/note.md', text: '고쳐 줘' } })).json().entry.id
    const answered = (await a.inject({ method: 'POST', url: `${R}/${id}/answer` })).json()
    const res = await a.inject({ method: 'POST', url: `${R}/${id}/apply`, payload: { answer: 0, baseHash: answered.hash } })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toContain('찾지 못했습니다')
    expect(fs.readFileSync(note, 'utf8')).toBe('a b c\n')
    expect(readComments(path.join(repo, 'workbench'), 'note-s').comments[0]!.answers).toHaveLength(1)
  })
})

describe('에이전트가 쓴 답 덧붙이기 (MCP answer_record)', () => {
  it('질문 아래에 에이전트 이름으로 답을 붙이고 질문을 답함으로 둔다', async () => {
    const q = (await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '질문', title: '프로젝트', text: '이 점은 어디서 왔나?' } })).json().entry.id
    const memo = (await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '메모', title: '프로젝트', text: '메모' } })).json().entry.id
    const res = await app.inject({ method: 'POST', url: `${R}/comments/project/${q}/answers`, payload: { by: 'codex · x\ny', body: '노트 a의 식 (2)에서 왔습니다.\n## 머리처럼 보이는 줄' } })
    expect(res.statusCode).toBe(200)
    expect(res.json().comments.find((c: { id: string }) => c.id === q)).toMatchObject({ state: '답함', answers: [{ by: 'codex x y', body: '노트 a의 식 (2)에서 왔습니다.\n\\## 머리처럼 보이는 줄' }] })
    expect((await app.inject({ method: 'POST', url: `${R}/comments/project/${memo}/answers`, payload: { by: 'codex', body: '답' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `${R}/comments/project/${q}/answers`, payload: { by: 'codex', body: '  ' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${R}/comments/project/${q}/answers`, payload: { body: '답' } })).statusCode).toBe(400)
  })

  it('지시는 대기로 남고, 에이전트가 하고 나서 단 답으로 답함이 된다', async () => {
    const order = (await app.inject({ method: 'POST', url: `${R}/comments/project`, payload: { kind: '지시', title: '프로젝트', text: '식 (3)을 검산해 줘' } })).json().entry
    expect(order.state).toBe('대기')
    const res = await app.inject({ method: 'POST', url: `${R}/comments/project/${order.id}/answers`, payload: { by: 'codex', body: '검산했습니다. 맞습니다.' } })
    expect(res.statusCode).toBe(200)
    expect(res.json().comments.find((c: { id: string }) => c.id === order.id)).toMatchObject({ kind: '지시', state: '답함', answers: [{ by: 'codex' }] })
  })
})
