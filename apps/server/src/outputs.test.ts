// 작업물 (12/2 「작업물 · Outputs」): 건네기 · 판 · 사용자 고침 · 쓰임 계산 · 보관 · 삭제 (docs/repo-format.md §17)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BIG, listOutputs, outputSlug, parseOutput } from './outputs.js'
import { invalidateProjects } from './projectReadCache.js'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

const AGENT = { 'x-rw-agent': 'claude-code' }
const list = async () => (await app.inject({ method: 'GET', url: `${R}/outputs` })).json() as { outputs: { id: string; name: string; state: string; stored: string; versions: { n: number; by: string; title?: string; kept: boolean }[]; hash: string; uses: { kind: string; ref: string }[]; outsideGit: boolean; preview: string; text?: string; kind: string }[]; tidy: { ids: string[] } }
// 목록은 노트를 캐시로 읽는다. 앱에서는 파일 알림이 캐시를 비운다: 시험은 파일을 바로 쓰므로 그 일을 대신 한다
const noticed = () => invalidateProjects(app.registry)
const add = (payload: Record<string, unknown>, headers: Record<string, string> = AGENT) => app.inject({ method: 'POST', url: `${R}/outputs`, headers, payload })

describe('작업물', () => {
  it('대화가 만든 파일을 건네면 outputs/<날짜>-<이름>/에 복사하고 원본은 남기며, 같은 대화 · 같은 이름은 새 판이 된다', async () => {
    fs.writeFileSync(path.join(repo, 'report.md'), '# 2절 점검\n\n식 (3)은 세 근거에서 나온다.\n')
    const r = await add({ path: 'report.md', description: '2절 유도 점검', chat: 'chat-a', chatTitle: '켐페 노트 2절 다듬기', note: '첫 판' })
    expect(r.statusCode).toBe(200)
    const o = r.json().output
    expect(o.id).toMatch(/^\d{4}-\d{2}-\d{2}-report$/)
    expect(o).toMatchObject({ name: 'report.md', kind: 'report', group: 'file', state: 'waiting', preview: 'text', outsideGit: false, versions: [{ n: 1, by: 'chat-a', title: '켐페 노트 2절 다듬기', agent: 'claude-code', note: '첫 판', kept: true }] })
    // 커밋하지 않은 파일도 원본이 제자리에 같은 내용으로 남는다
    expect(fs.readFileSync(path.join(repo, 'report.md'), 'utf8')).toBe('# 2절 점검\n\n식 (3)은 세 근거에서 나온다.\n')
    const dir = path.join(repo, 'workbench/outputs', o.id)
    expect(fs.readFileSync(path.join(dir, 'report.md'), 'utf8')).toContain('세 근거')
    expect(fs.existsSync(path.join(dir, '.versions/1/report.md'))).toBe(true)
    expect(parseOutput(fs.readFileSync(path.join(dir, 'output.yaml'), 'utf8'))).toMatchObject({ name: 'report.md', state: 'waiting', chat: 'chat-a' })

    // 같은 대화가 같은 이름을 다시: 판 2
    fs.writeFileSync(path.join(repo, 'report.md'), '# 2절 점검\n\n고친 판\n')
    const r2 = (await add({ path: 'report.md', chat: 'chat-a' })).json().output
    expect(r2.id).toBe(o.id)
    expect(r2.versions.map((v: { n: number }) => v.n)).toEqual([1, 2])
    // 다른 대화면 새 작업물
    fs.writeFileSync(path.join(repo, 'report.md'), 'x')
    const r3 = (await add({ path: 'report.md', chat: 'chat-b' })).json().output
    expect(r3.id).toBe(`${o.id}-2`)
  })

  it('사용자가 폴더에서 고치면 「나」의 새 판이 되고, 기다림이면 확인함으로 센다', async () => {
    const o = (await list()).outputs.find((x) => x.name === 'report.md' && x.versions.length === 2)!
    const dir = path.join(repo, 'workbench/outputs', o.id)
    fs.writeFileSync(path.join(dir, 'report.md'), '# 2절 점검\n\n내가 고친 판\n')
    const after = (await list()).outputs.find((x) => x.id === o.id)!
    expect(after.versions.map((v) => [v.n, v.by])).toEqual([[1, 'chat-a'], [2, 'chat-a'], [3, 'me']])
    expect(after.state).toBe('checked')
    // 예전 판은 그대로 남아 연다
    expect(fs.readFileSync(path.join(dir, '.versions/2/report.md'), 'utf8')).toContain('고친 판')
    const v2 = await app.inject({ method: 'GET', url: `${R}/outputs/${o.id}/file?v=2` })
    expect(v2.statusCode).toBe(200)
    expect(v2.body).toContain('고친 판')
    expect(v2.headers['content-type']).toContain('text/plain')
  })

  it('노트 본문이나 흐름 시도의 files가 가리키면 쓰임이 되고, 그동안 보관 · 삭제를 거절한다. 근거에서 빼면 돌아온다', async () => {
    const o = (await list()).outputs.find((x) => x.name === 'report.md' && x.versions.length === 3)!
    const note = path.join(repo, 'workbench/notes/out-use')
    fs.mkdirSync(note, { recursive: true })
    fs.writeFileSync(path.join(note, 'note.md'), `# 근거\n\n[점검](../../outputs/${o.id}/report.md)\n`)
    noticed()
    const used = (await list()).outputs.find((x) => x.id === o.id)!
    expect(used.state).toBe('used')
    expect(used.stored).toBe('checked')
    expect(used.uses).toMatchObject([{ kind: 'note', ref: 'workbench/notes/out-use/note.md' }])
    expect((await app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, payload: { baseHash: used.hash, state: 'archived' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'DELETE', url: `${R}/outputs/${o.id}`, payload: { baseHash: used.hash } })).statusCode).toBe(400)
    // 흐름 시도의 files
    const flow = path.join(repo, 'workbench/problems/out-flow')
    fs.mkdirSync(flow, { recursive: true })
    fs.writeFileSync(path.join(flow, 'problem.yaml'), 'format: 1\nquestion: 식 (3)이 맞는가?\nstate: open\nby: user\ncreated: 2026-12-02\n')
    fs.writeFileSync(path.join(flow, 'a.yaml'), `format: 1\nmethod: 점검\nstate: reported\nby: claude-code\ncreated: 2026-12-02T10:00\nfiles: [workbench/outputs/${o.id}/report.md#2절]\n`)
    const both = (await list()).outputs.find((x) => x.id === o.id)!
    expect(both.uses.map((u) => [u.kind, u.ref])).toEqual([['note', 'workbench/notes/out-use/note.md'], ['attempt', 'out-flow/a']])
    fs.rmSync(note, { recursive: true })
    fs.rmSync(flow, { recursive: true })
    noticed()
    expect((await list()).outputs.find((x) => x.id === o.id)!.state).toBe('checked')
  })

  it('보관 · 되돌리기는 사용자만, 삭제도 사용자만 확인 hash로. 에이전트는 거절', async () => {
    const o = (await list()).outputs.find((x) => x.name === 'report.md' && x.versions.length === 1)!
    expect((await app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, headers: AGENT, payload: { baseHash: o.hash, state: 'archived' } })).statusCode).toBe(403)
    const arch = await app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, payload: { baseHash: o.hash, state: 'archived' } })
    expect(arch.statusCode).toBe(200)
    expect(arch.json().output).toMatchObject({ state: 'archived' })
    expect((await app.inject({ method: 'PATCH', url: `${R}/outputs/${o.id}`, payload: { baseHash: o.hash, state: 'checked' } })).statusCode).toBe(409)
    const h = arch.json().output.hash
    expect((await app.inject({ method: 'DELETE', url: `${R}/outputs/${o.id}`, headers: AGENT, payload: { baseHash: h } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'DELETE', url: `${R}/outputs/${o.id}`, payload: { baseHash: h } })).statusCode).toBe(200)
    expect(fs.existsSync(path.join(repo, 'workbench/outputs', o.id))).toBe(false)
    expect((await app.inject({ method: 'DELETE', url: `${R}/outputs/..%2Fnotes`, payload: { baseHash: h } })).statusCode).toBe(400)
  })

  it('저장소 · 임시 폴더 밖, 링크, 폴더, .git 안, 이미 작업물인 파일은 건네지 않는다', async () => {
    const outside = fs.mkdtempSync(path.join(path.dirname(repo), 'outside-'))
    // 임시 폴더 아래라 테스트에서는 밖이 아니다: 홈 아래처럼 저장소 · 임시 폴더 밖인 경로를 흉내 내려 존재하는 아무 파일 대신 /etc/hosts를 쓴다
    if (fs.existsSync('/etc/hosts')) expect((await add({ path: '/etc/hosts' })).statusCode).toBe(403)
    fs.writeFileSync(path.join(outside, 'x.txt'), 'x')
    fs.symlinkSync(path.join(outside, 'x.txt'), path.join(repo, 'link.txt'))
    expect((await add({ path: 'link.txt' })).statusCode).toBe(400)
    expect((await add({ path: 'workbench' })).statusCode).toBe(400)
    expect((await add({ path: '.git/HEAD' })).statusCode).toBeGreaterThanOrEqual(400)
    const any = (await list()).outputs[0]!
    expect((await add({ path: `workbench/outputs/${any.id}/${any.name}` })).statusCode).toBe(400)
    fs.writeFileSync(path.join(repo, 'bad.txt'), 'x')
    expect((await add({ path: 'bad.txt', name: '../x.txt' })).statusCode).toBe(400)
    fs.rmSync(path.join(repo, 'link.txt'))
  })

  it('임시 폴더의 파일은 옮기고, 10MB가 넘는 파일은 폴더의 .gitignore 한 줄로 git에서 뺀다', async () => {
    const src = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-out-')), 'run [all].parquet')
    fs.writeFileSync(src, Buffer.alloc(BIG + 1))
    const o = (await add({ path: src, chat: 'chat-c' })).json().output
    expect(fs.existsSync(src)).toBe(false)
    expect(o).toMatchObject({ kind: 'data', group: 'data', outsideGit: true, preview: 'none', id: expect.stringMatching(/-run-all$/) })
    const dir = path.join(repo, 'workbench/outputs', o.id)
    expect(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')).toBe('run \\[all\\].parquet\n')
    // 큰 파일은 지금 판의 사본을 두지 않는다. 새 판이 오면 앞 판을 사본 자리로 옮겨 둔다
    expect(fs.existsSync(path.join(dir, '.versions'))).toBe(false)
    const src2 = path.join(path.dirname(src), 'again.parquet')
    fs.writeFileSync(src2, Buffer.alloc(BIG + 2))
    const o2 = (await add({ path: src2, name: 'run [all].parquet', chat: 'chat-c' })).json().output
    expect(o2.versions.map((v: { kept: boolean }) => v.kept)).toEqual([true, true])
    expect(fs.statSync(path.join(dir, '.versions/1/run [all].parquet')).size).toBe(BIG + 1)
  })

  it('보관한 지 30일이 넘고 근거로 쓰이지 않는 것은 정리해도 될 것으로 알리기만 한다', () => {
    const wb = new Workbench(path.join(repo, 'workbench'))
    const now = listOutputs(wb)
    const o = now.outputs[0]!
    const file = path.join(repo, 'workbench/outputs', o.id, 'output.yaml')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^state: .*$/m, 'state: archived\narchived: 2026-10-01T10:00'))
    const later = listOutputs(wb, new Date("2026-12-02T12:00"))
    expect(later.tidy.ids).toEqual([o.id])
    expect(fs.existsSync(path.dirname(file))).toBe(true)
  })

  it('앱 안 편집기로 고치면 「나」의 새 판이 되고, 에이전트 · 낡은 hash · 폴더 고침 · 글이 아닌 형식은 거절한다 (명세 92)', async () => {
    fs.writeFileSync(path.join(repo, 'graph.tikz'), '\\begin{tikzpicture}\\node {A};\\end{tikzpicture}\n')
    const o = (await add({ path: 'graph.tikz', chat: 'chat-edit' })).json().output
    const put = (payload: Record<string, unknown>, headers: Record<string, string> = {}) => app.inject({ method: 'PUT', url: `${R}/outputs/${o.id}/text`, headers, payload })
    const text = '\\begin{tikzpicture}\\node {B};\\end{tikzpicture}\n'
    expect((await put({ baseHash: o.hash, text }, AGENT)).statusCode).toBe(403)
    const r = await put({ baseHash: o.hash, text })
    expect(r.statusCode).toBe(200)
    const e = r.json().output
    expect(e.versions.map((v: { n: number; by: string }) => [v.n, v.by])).toEqual([[1, 'chat-edit'], [2, 'me']])
    expect(e.state).toBe('checked')
    const dir = path.join(repo, 'workbench/outputs', o.id)
    expect(fs.readFileSync(path.join(dir, 'graph.tikz'), 'utf8')).toContain('node {B}')
    expect(fs.readFileSync(path.join(dir, '.versions/1/graph.tikz'), 'utf8')).toContain('node {A}')
    // 읽은 뒤 바뀐 hash
    expect((await put({ baseHash: o.hash, text: 'x' })).statusCode).toBe(409)
    // 폴더에서 고친 뒤 아직 판으로 받지 않았으면 409, 파일은 그대로
    fs.writeFileSync(path.join(dir, 'graph.tikz'), 'folder edit\n')
    expect((await put({ baseHash: e.hash, text: 'x' })).statusCode).toBe(409)
    expect(fs.readFileSync(path.join(dir, 'graph.tikz'), 'utf8')).toBe('folder edit\n')
    // 같은 글로 저장하면 판이 늘지 않는다
    const now = (await list()).outputs.find((x) => x.id === o.id)!
    expect(now.versions.length).toBe(3)
    expect((await put({ baseHash: now.hash, text: 'folder edit\n' })).json().output.versions.length).toBe(3)
    // 글이 아닌 형식
    fs.writeFileSync(path.join(repo, 'pic.png'), Buffer.from([0x89, 0x50]))
    const png = (await add({ path: 'pic.png', chat: 'chat-edit' })).json().output
    expect((await app.inject({ method: 'PUT', url: `${R}/outputs/${png.id}/text`, payload: { baseHash: png.hash, text: 'x' } })).statusCode).toBe(400)
  })

  it('tsv도 고치고, 판에 적을 한 줄(note)을 받는다 (명세 122)', async () => {
    fs.writeFileSync(path.join(repo, 'edit.tsv'), 'a\tb\n1\t2\n')
    const o = (await add({ path: 'edit.tsv', chat: 'chat-edit' })).json().output
    const r = await app.inject({ method: 'PUT', url: `${R}/outputs/${o.id}/text`, payload: { baseHash: o.hash, text: 'a\tb\n1\t3\n', note: ' 값을 고침 ' } })
    expect(r.statusCode).toBe(200)
    expect(r.json().output.versions.at(-1)).toMatchObject({ n: 2, by: 'me', note: '값을 고침' })
  })

  it('sha를 적기 전에 만든 옛 판도 앱 안 편집기로 고친다 (명세 92 Mac 확인)', async () => {
    fs.writeFileSync(path.join(repo, 'old-note.md'), '# 옛 글\n')
    const o = (await add({ path: 'old-note.md', chat: 'chat-old' })).json().output
    const dir = path.join(repo, 'workbench/outputs', o.id)
    const yaml = path.join(dir, 'output.yaml')
    fs.writeFileSync(yaml, fs.readFileSync(yaml, 'utf8').replace(/^\s*sha: .*\n/m, ''))
    const before = (await list()).outputs.find((x) => x.id === o.id)!
    const r = await app.inject({ method: 'PUT', url: `${R}/outputs/${o.id}/text`, payload: { baseHash: before.hash, text: '# 옛 글\n\n한 줄 더\n' } })
    expect(r.statusCode).toBe(200)
    expect(r.json().output.versions.map((v: { n: number; by: string }) => [v.n, v.by])).toEqual([[1, 'chat-old'], [2, 'me']])
    const saved = fs.readFileSync(yaml, 'utf8')
    // 옛 판에는 sha를 적지 않고, 새 판에만 적는다
    expect(saved.match(/sha: /g)).toHaveLength(1)
  })

  it('폴더 이름의 뒷부분은 이름의 영문 · 숫자', () => {
    expect(outputSlug('Euler check figure.svg')).toBe('euler-check-figure')
    expect(outputSlug('색 바꾸기 횟수.png')).toBe('output')
    expect(tmp).toBeTruthy()
  })
})
