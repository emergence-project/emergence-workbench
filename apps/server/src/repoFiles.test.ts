import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { app, R, repo, useSampleApp } from './testkit.js'

// 기록 글 속 저장소 경로 열기 (10/19 피드백 09:53, 시안 안 1): 옮긴 파일은 git 이력으로 찾고, 지운 파일은 지우기 전 판을
useSampleApp()

const g = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' })
const file = (q: string) => app.inject({ method: 'GET', url: `${R}/file?${q}` })

describe('기록 글 속 저장소 경로', () => {
  beforeAll(() => {
    fs.rmSync(path.join(repo, '.git'), { recursive: true, force: true })
    g('init', '-q')
    fs.mkdirSync(path.join(repo, 'GOVERNMENT/pad'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'GOVERNMENT/pad/guide.md'), '# Guide\n\nA1 check the sign.\n')
    fs.writeFileSync(path.join(repo, 'GOVERNMENT/pad/old-plan.md'), '# Plan\n\nretired\n')
    g('add', '-A'); g('commit', '-qm', 'start')
    fs.mkdirSync(path.join(repo, 'docs/reviews'), { recursive: true })
    g('mv', 'GOVERNMENT/pad/guide.md', 'docs/reviews/guide.md')
    g('rm', '-q', 'GOVERNMENT/pad/old-plan.md')
    g('commit', '-qm', 'move GOVERNMENT')
  })

  it('있는 파일은 그대로, 내용은 body=1일 때만', async () => {
    const meta = (await file('path=docs/reviews/guide.md')).json()
    expect(meta).toMatchObject({ status: 'here', path: 'docs/reviews/guide.md', kind: 'markdown' })
    expect(meta.text).toBeUndefined()
    expect((await file('path=./docs/reviews/guide.md&body=1')).json().text).toContain('A1 check the sign.')
  })

  it('옮긴 파일은 git 이력에서 새 자리를 찾고, 옮긴 커밋의 시각을 알린다', async () => {
    const r = (await file('path=GOVERNMENT/pad/guide.md&body=1')).json()
    expect(r).toMatchObject({ asked: 'GOVERNMENT/pad/guide.md', path: 'docs/reviews/guide.md', status: 'moved', kind: 'markdown' })
    expect(r.at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(r.text).toContain('A1')
  })

  it('앞 폴더를 줄여 적은 경로는 옮긴 것과 가른다 (12/23 피드백 15:20)', async () => {
    expect((await file('path=reviews/guide.md')).json()).toMatchObject({ path: 'docs/reviews/guide.md', status: 'moved', short: true })
    // 폴더가 다르면 줄인 것이 아니고, git 이력으로 찾은 것도 아니다
    const other = (await file('path=other/guide.md')).json()
    expect(other).toMatchObject({ path: 'docs/reviews/guide.md', status: 'moved' })
    expect(other.short).toBeUndefined()
    expect((await file('path=GOVERNMENT/pad/guide.md')).json().short).toBeUndefined()
  })

  it('지운 파일은 지우기 전 마지막 판을 보인다', async () => {
    const r = (await file('path=GOVERNMENT/pad/old-plan.md&body=1')).json()
    expect(r).toMatchObject({ status: 'deleted', path: 'GOVERNMENT/pad/old-plan.md' })
    expect(r.text).toContain('retired')
  })

  it('이력도 같은 이름도 없으면 missing, 저장소 밖과 .git은 거절', async () => {
    expect((await file('path=nowhere/none.md')).json()).toMatchObject({ status: 'missing' })
    expect((await file('path=../outside.md')).statusCode).toBe(400)
    expect((await file('path=.git/config')).statusCode).toBe(400)
    expect((await file('path=.GIT/config')).statusCode).toBe(400)
    expect((await file('path=sub/.git/config')).statusCode).toBe(400)
    expect((await app.inject({ method: 'GET', url: `${R}/file/raw?path=docs/reviews/guide.md` })).body).toContain('# Guide')
    expect((await app.inject({ method: 'POST', url: `${R}/file/open`, payload: { path: 'GOVERNMENT/pad/guide.md' } })).statusCode).toBe(404)
  })

  it('저장소 안의 링크가 밖의 파일을 가리키면 내용도 원본도 내보내지 않는다 (보안 검토 L1)', async () => {
    const secret = path.join(path.dirname(repo), 'secret.md')
    fs.writeFileSync(secret, 'TOP SECRET\n')
    fs.symlinkSync(secret, path.join(repo, 'docs/leak.md'))
    const meta = await file('path=docs/leak.md&body=1')
    expect(meta.body).not.toContain('TOP SECRET')
    const raw = await app.inject({ method: 'GET', url: `${R}/file/raw?path=docs/leak.md` })
    expect(raw.statusCode).toBe(403)
    expect(raw.body).not.toContain('TOP SECRET')
  })

  it('웹 쪽은 가둔 틀로 준다: 스크립트는 돌되 바깥 연결이 없고, 웹 쪽이 아니면 거절 (12/22)', async () => {
    fs.writeFileSync(path.join(repo, 'docs/page.html'), '<!doctype html><p>쪽</p>')
    expect((await file('path=docs/page.html&body=1')).json()).toMatchObject({ status: 'here', kind: 'html' })
    const get = (q: string) => app.inject({ method: 'GET', url: `${R}/file/raw?${q}` })
    const page = await get('path=docs/page.html&view=frame')
    expect(page.headers['content-security-policy']).toMatch(/^default-src 'none'.*connect-src 'none'.*sandbox allow-scripts$/)
    expect(page.body).toContain('<iframe sandbox="allow-scripts" srcdoc="<!doctype html>')
    expect((await get('path=docs/reviews/guide.md&view=frame')).statusCode).toBe(400)
    expect((await get('path=../x.html&view=frame')).statusCode).toBe(400)
    fs.rmSync(path.join(repo, 'docs/page.html'))
  })

  it('커밋 번호: GitHub 원격 브랜치에 있는 커밋만 돌려주고, 적힌 번호 그대로 준다 (12/23)', async () => {
    const sha = (ref: string) => execFileSync('git', ['-C', repo, 'rev-parse', ref]).toString().trim()
    const get = async (...shas: string[]) => (await app.inject({ method: 'GET', url: `${R}/commits?sha=${shas.join(',')}` })).json()
    const first = sha('HEAD~1'), last = sha('HEAD'), tree = sha('HEAD^{tree}')
    // 원격이 없으면 열 곳이 없다
    expect(await get(first)).toEqual({ web: null, shas: [] })
    g('remote', 'add', 'origin', 'https://github.com/example/sample.git')
    // 첫 커밋만 올라간 모습: 올리지 않은 커밋은 뺀다
    g('update-ref', 'refs/remotes/origin/main', first)
    expect(await get(first.slice(0, 7), last.slice(0, 7), 'deadbeef1', tree, first.slice(0, 5), '--all')).toEqual({ web: 'https://github.com/example/sample', shas: [first.slice(0, 7)] })
    g('update-ref', 'refs/remotes/origin/main', last)
    expect((await get(first, last.slice(0, 9))).shas).toEqual([first, last.slice(0, 9)])
    // GitHub이 아닌 원격
    g('remote', 'set-url', 'origin', 'https://git.example.org/a/b.git')
    expect(await get(first)).toEqual({ web: null, shas: [] })
    g('remote', 'remove', 'origin')
  })

  it('파일 목록: git이 추적하는 파일과 새 파일, 커밋 안 한 변경 (프로젝트 정보 › 파일)', async () => {
    fs.writeFileSync(path.join(repo, 'docs/reviews/guide.md'), '# Guide\n\nchanged\n')
    fs.writeFileSync(path.join(repo, 'docs/new.txt'), 'new\n')
    const r = (await app.inject({ method: 'GET', url: `${R}/files` })).json()
    expect(r.source).toBe('git')
    const paths = r.files.map((f: { path: string }) => f.path)
    expect(paths).toEqual(expect.arrayContaining(['docs/reviews/guide.md', 'docs/new.txt']))
    expect(paths).not.toContain('GOVERNMENT/pad/old-plan.md')
    expect(paths.some((p: string) => p.startsWith('.git/'))).toBe(false)
    expect(r.changed).toEqual(expect.arrayContaining(['docs/reviews/guide.md', 'docs/new.txt']))
  })
})
