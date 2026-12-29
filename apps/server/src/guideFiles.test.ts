// 지침 파일을 보고 고치고 잠근다 (명세 126 C1 · C2 · C3)
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { withLock } from './guideFiles.js'
import { app, R, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const RULE = 'workbench/rules/writing-style.md'
let repo = ''
const at = (file: string) => path.join(repo, file)
const read = (file: string) => fs.readFileSync(at(file), 'utf8')
const list = async () => (await app.inject({ method: 'GET', url: `${R}/guides` })).json().files as { file: string; title: string; locked: boolean }[]
const get = async (file: string) => app.inject({ method: 'GET', url: `${R}/guides/doc?file=${encodeURIComponent(file)}` })
const put = async (what: 'doc' | 'lock', payload: Record<string, unknown>, headers: Record<string, string> = {}) => app.inject({ method: 'PUT', url: `${R}/guides/${what}`, payload, headers })

beforeAll(() => {
  repo = path.dirname(app.registry.get(R.split('/').pop()!).root)
  fs.mkdirSync(at('workbench/rules'), { recursive: true })
  fs.writeFileSync(at('AGENTS.md'), '# Rules\n\nRead first.\n')
  fs.writeFileSync(at(RULE), '---\ntitle: 문체\nstatus: accepted\n---\n\n# 문체\n\n- 한 문장에 한 생각.\n')
  fs.writeFileSync(at('workbench/rules/zz-notation.md'), '# 기호\n')
})

describe('지침 파일', () => {
  it('맨 위 파일과 workbench/rules/의 파일을 모두 보인다', async () => {
    expect(await list()).toEqual([
      { file: 'AGENTS.md', title: 'AGENTS.md', locked: false },
      { file: RULE, title: '문체', locked: false },
      { file: 'workbench/rules/zz-notation.md', title: '기호', locked: false },
    ])
  })

  it('본문만 고치고 머리말은 그대로 둔다. 바깥에서 바뀐 파일은 덮어쓰지 않는다', async () => {
    const d = (await get(RULE)).json()
    expect(d.body).not.toContain('status:')
    expect((await put('doc', { file: RULE, body: `${d.body}- 새 줄.\n`, baseHash: d.hash })).statusCode).toBe(200)
    expect(read(RULE)).toBe('---\ntitle: 문체\nstatus: accepted\n---\n\n# 문체\n\n- 한 문장에 한 생각.\n- 새 줄.\n')
    const again = await put('doc', { file: RULE, body: '덮어쓰기\n', baseHash: d.hash })
    expect(again.statusCode).toBe(409)
    expect(read(RULE)).toContain('새 줄')
  })

  it('잠그면 고치지 않고, 풀면 파일이 잠그기 전과 같다', async () => {
    for (const file of ['AGENTS.md', RULE]) {
      const before = read(file)
      const d = (await get(file)).json()
      const locked = await put('lock', { file, locked: true, baseHash: d.hash })
      expect(locked.json()).toMatchObject({ locked: true, body: d.body })
      expect((await put('doc', { file, body: 'x\n', baseHash: locked.json().hash })).statusCode).toBe(423)
      expect((await put('lock', { file, locked: false, baseHash: locked.json().hash })).json().locked).toBe(false)
      expect(read(file)).toBe(before)
    }
  })

  it('에이전트의 고치기와 잠금은 거절한다', async () => {
    const d = (await get(RULE)).json()
    const agent = { 'x-rw-agent': 'claude-code' }
    expect((await put('doc', { file: RULE, body: 'x\n', baseHash: d.hash }, agent)).statusCode).toBe(403)
    expect((await put('lock', { file: RULE, locked: false, baseHash: d.hash }, agent)).statusCode).toBe(403)
  })

  it('노트 도구의 길은 지침 파일을 거절하며 제안하는 길을 알리고, 다른 파일의 거절은 그대로다', async () => {
    const note = async (file: string) => app.inject({ method: 'GET', url: `${R}/manuscript/part?file=${encodeURIComponent(file)}` })
    const edit = async (file: string) => app.inject({ method: 'POST', url: '/api/agent-edits/write', headers: { 'x-rw-agent': 'claude-code' }, payload: { target: { kind: 'note', rid: R.split('/').pop(), file }, agent: 'claude-code', baseHash: 'h', edits: [{ old: 'a', new: 'b', reason: 'r' }] } })
    for (const file of ['AGENTS.md', RULE]) for (const r of [await note(file), await edit(file)]) {
      expect([400, 404], r.body).toContain(r.statusCode)
      expect(r.json().error).toContain('guide_propose')
    }
    const other = await note('workbench/research.yaml')
    expect(other.statusCode).toBe(400)
    expect(other.json().error).toBe('원고에 속한 파일이 아님: workbench/research.yaml')
  })

  it('지침이 아닌 파일과 저장소 밖을 가리키는 링크는 열지 않는다', async () => {
    fs.writeFileSync(path.join(tmp, 'outside-guide.md'), 'secret\n')
    fs.symlinkSync(path.join(tmp, 'outside-guide.md'), at('CLAUDE.md'))
    for (const file of ['workbench/research.yaml', '../outside-guide.md', 'workbench/rules/../research.yaml', 'CLAUDE.md']) expect((await get(file)).statusCode).toBe(404)
    fs.rmSync(at('CLAUDE.md'))
  })

  it('CLAUDE.md가 AGENTS.md를 가리키는 링크면 링크를 남기고 그 파일을 고친다', async () => {
    fs.symlinkSync('AGENTS.md', at('CLAUDE.md'))
    const d = (await get('CLAUDE.md')).json()
    expect((await put('doc', { file: 'CLAUDE.md', body: '# Both\n', baseHash: d.hash })).statusCode).toBe(200)
    expect(fs.lstatSync(at('CLAUDE.md')).isSymbolicLink()).toBe(true)
    expect(read('AGENTS.md')).toBe('# Both\n')
    fs.rmSync(at('CLAUDE.md'))
  })
})

describe('withLock', () => {
  it('CRLF 파일의 줄바꿈과 다른 칸을 지킨다', () => {
    const raw = '---\r\ntitle: A\r\n---\r\nbody\r\n'
    expect(withLock(raw, true)).toBe('---\r\ntitle: A\r\nlocked: true\r\n---\r\nbody\r\n')
    expect(withLock(withLock(raw, true), false)).toBe(raw)
  })
})
