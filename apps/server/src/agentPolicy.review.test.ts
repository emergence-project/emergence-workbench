// 중앙 판정 점검의 독립 검토(12/1)가 찾은 것의 재현과 고친 뒤. 판정 함수만 부른다 (명령을 돌리지 않는다). 폴더와 링크는 시험이 임시 폴더 안에 만들고 지운다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tempShape } from '@rw/core'
import { appTreeGit } from './agentAppTree.js'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { realTemp, simpleGlob } from './agentTemp.js'
import { CENTRAL_GIT } from './centralGuide.js'

const base = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, readable: [], claimedBy: () => undefined } satisfies Partial<PolicyCtx>
const one: PolicyCtx = { ...base, repo: '/w/app', appRoot: '/w/app' }
const bash = (ctx: PolicyCtx, command: string) => judge(ctx, 'Bash', { command })
const never = (ctx: PolicyCtx, command: string) => { const v = bash(ctx, command); return v.kind === 'deny' && v.message.includes('even with the user') }
const TMP = fs.realpathSync(os.tmpdir())

describe.skipIf(process.platform === 'win32' || !tempShape(`${TMP}/x`))('검토 ① ②: 무늬', () => {
  let dir = ''
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(TMP, 'rw-review-'))
    fs.mkdirSync(path.join(dir, 'a'.repeat(200)))
    fs.mkdirSync(path.join(dir, 'D/a/b'), { recursive: true })
    fs.symlinkSync('/usr', path.join(dir, 'D/a/b/l'))
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('① 재현: 별이 많은 무늬와 긴 이름에서도 판정 한 번이 바로 끝난다 (되짚기로 서버가 멈추지 않는다)', () => {
    const wild = `${'*a'.repeat(12)}*b`
    const read: PolicyCtx = { rid: 'p', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined }
    const took = (run: () => unknown) => Math.min(...[0, 1, 2].map(() => { const t = performance.now(); run(); return performance.now() - t }))
    expect(took(() => realTemp()(`${dir}/${wild}/x`))).toBeLessThan(500)
    expect(took(() => bash(one, `rm -rf ${dir}/${wild}/x`))).toBeLessThan(500)
    expect(took(() => bash(read, `ls ${dir.replace(/^\/private\/tmp\//, '/tmp/')}/${wild}/x`))).toBeLessThan(500)
    expect(took(() => simpleGlob(wild)!('a'.repeat(5000)))).toBeLessThan(500)
  })
  it('① 무늬 맞추기는 전과 같은 답을 낸다', () => {
    const fits = (pattern: string, name: string) => simpleGlob(pattern)!(name)
    for (const [p, n] of [['*', ''], ['*', 'abc'], ['a*', 'abc'], ['*c', 'abc'], ['a*c', 'abc'], ['a*c', 'ac'], ['?b?', 'abc'], ['*a*a*b', 'xayazb'], ['re*', 'real'], ['??t', 'out'], ['a.b', 'a.b'], ['**', 'x'], ['*.png', 'a.b.png']] as const) expect(fits(p, n), `${p} ${n}`).toBe(true)
    for (const [p, n] of [['a*', 'bc'], ['*c', 'cb'], ['a*c', 'abd'], ['?', ''], ['?', 'ab'], ['a.b', 'axb'], ['*a*a*b', 'xayb'], ['abc', 'ab'], ['ab', 'abc'], ['*.png', 'a.pn']] as const) expect(fits(p, n), `${p} ${n}`).toBe(false)
    // 그 밖의 무늬 글자는 모든 이름에 맞을 수 있다고 본다
    for (const p of ['[ab]*', 'a{b,c}', '*(x)', '^a', 'a#']) expect(simpleGlob(p), p).toBeNull()
  })
  it('② 재현: 재귀 무늬 ** 는 몇 층이든 내려가므로 밖으로 본다', () => {
    for (const c of [`rm -rf ${dir}/D/**/l/x`, `rm -rf ${dir}/**/l/x`, `rm -rf ${dir}/D/**`, `find ${dir}/D/**/l -delete`]) expect(never(one, c), c).toBe(true)
    expect(realTemp()(`${dir}/D/**/l/x`)).toBe(false)
    // 한 층짜리 무늬는 전처럼 따라가 본다
    expect(bash(one, `rm -rf ${dir}/D/*/x`).kind).toBe('ask')
    expect(never(one, `rm -rf ${dir}/D/*/*/l/x`)).toBe(true)
  })
})

describe('검토 ④ (다): 앱 폴더를 가리키는 폴더', () => {
  let tmp = '', app = '', work = ''
  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(TMP, 'rw-review-tree-'))
    app = path.join(tmp, 'app')
    work = path.join(tmp, 'work')
    fs.mkdirSync(path.join(app, 'apps'), { recursive: true })
    fs.mkdirSync(path.join(work, 'sub'), { recursive: true })
    fs.mkdirSync(path.join(tmp, 'other/.git'), { recursive: true })
    // 앱 폴더 안을 가리키는 링크: 그 뒤의 .. 는 글자로는 밖(tmp), 실제로는 앱 폴더다
    fs.symlinkSync(path.join(app, 'apps'), path.join(tmp, 'toapp'))
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('④ 재현: 앱 폴더 안을 가리키는 링크 뒤의 .. 도 앱 폴더다', () => {
    for (const c of [
      `git -C ${tmp}/toapp/.. checkout main`, `git --git-dir=${tmp}/toapp/../.git checkout main`, `git --work-tree=${tmp}/toapp/.. checkout main`, `cd -P ${tmp}/toapp/.. && git stash`,
      `cd ${tmp}/toapp && git -C .. pull`, `git -C ${tmp}/toapp -C .. reset HEAD~1`, `git --git-dir=${tmp}/toapp/../.git --work-tree=${tmp}/other checkout main`,
    ]) expect(appTreeGit(app, work, c), c).toBeDefined()
    expect(never({ ...base, repo: work, appRoot: app }, `git -C ${tmp}/toapp/.. checkout main`)).toBe(true)
    // 글자로도 실제로도 앱 폴더 밖이면 전과 같다
    for (const c of [`git -C ${tmp}/other/.git/.. checkout main`, `git -C ${work}/sub/.. checkout main`, 'git -C sub/.. checkout main']) expect(appTreeGit(app, work, c), c).toBeUndefined()
  })
  it('2차 검토: --git-dir 와 --work-tree 를 둘 다 밖으로 적어도 시작 폴더가 앱 폴더면 막는다 (예외를 뺐다)', () => {
    const o = `--git-dir=${tmp}/other/.git`
    for (const c of [
      `git ${o} --work-tree=${tmp}/other checkout main`,
      // 예외를 속이던 길: 앱 폴더를 품는 작업 트리, 시작 폴더의 파일에 쓰는 apply, 앱 폴더로 내어 쓰는 checkout-index
      `git ${o} --work-tree=.. clean -ffdx`, `git ${o} --work-tree=~ clean -ffdx`, `git ${o} --work-tree=/ checkout -f main`, `git ${o} --work-tree=${tmp}/other apply x.patch`,
      `git ${o} --work-tree=${tmp}/other checkout-index --prefix=${app}/ -a`,
    ]) {
      expect(appTreeGit(app, app, c), c).toBeDefined()
      expect(never({ ...base, repo: app, appRoot: app }, c), c).toBe(true)
    }
  })
  it('⑥ 재현: 앱 폴더를 품는 폴더(부모 · 홈 · /)를 겨눈 git 도 앱 폴더를 건드릴 수 있다: 막는다', () => {
    const o = `--git-dir=${tmp}/other/.git`
    for (const c of [
      `git ${o} --work-tree=${tmp} clean -ffdx`, `git -C ${tmp} --work-tree=. checkout -f main`, `git -C ${tmp} checkout main`, `cd ${tmp} && git stash`, `git ${o} --work-tree=/ clean -ffdx`,
      `git -C / pull`, `git -C ${work}/.. reset HEAD~1`, `cd ${work} && cd .. && git clean -fd`, `git --work-tree ${tmp} ${o} restore .`, `git -C ${tmp}/toapp/../.. checkout main`,
    ]) {
      expect(appTreeGit(app, work, c), c).toBeDefined()
      expect(never({ ...base, repo: work, appRoot: app }, c), c).toBe(true)
    }
    // 앱 폴더를 품지 않는 곳은 전과 같다 (작업 폴더, 다른 저장소)
    for (const c of ['git checkout main', `git -C ${tmp}/other checkout main`, `git -C ${work}/sub pull`, `cd ${tmp}/other && git stash`]) expect(appTreeGit(app, work, c), c).toBeUndefined()
    // 읽기만 하는 git 은 어디서든 그대로다
    expect(bash({ ...base, repo: work, appRoot: app }, `git -C ${tmp} status`).kind).toBe('allow')
    // 작업 폴더가 앱 폴더를 품으면(설정이 받는다: 앱 폴더 안만 받지 않는다) 작업 폴더에서의 작업 트리 git 도 막힌다
    expect(appTreeGit(app, tmp, 'git checkout main')).toBe('checkout')
  })
})

describe('검토 (가) (나): 과잉 막기', () => {
  const body = ['Before: x', '', 'git pull --rebase 로 받는다', '- git checkout main 뒤에 다시 시작', 'git stash', 'EOF'].join('\n')
  it('2차 검토: 커밋 · PR 글의 히어독 본문도 명령으로 읽어 막는다 (예외를 뺐다). 돌려주는 말이 길을 알린다', () => {
    const hint = 'starts with git checkout'
    for (const c of [`git commit -m "$(cat <<'EOF'\n${body}\n)"`, `git commit -F - <<'EOF'\n${body}`, `gh pr create --title t --body "$(cat <<'EOF'\n${body}\n)"`, `gh pr comment 3 --body "$(cat <<'EOF'\n${body}\n)"`, `git tag -a v1 -m "$(cat <<'EOF'\n${body}\n)"`]) {
      const v = bash(one, c)
      expect(never(one, c), c).toBe(true)
      expect(v.kind === 'deny' && v.message, c).toContain(hint)
      expect(v.kind === 'deny' && v.message, c).toContain('--body-file <file>')
    }
    // 예외를 속이던 길도 막힌다: 주석으로 가린 히어독, 구분자 뒤의 보이지 않는 글자, 본문의 ) 로 치환을 일찍 닫기
    for (const c of [
      `git commit -m x #"$(cat <<'EOF'\ngit checkout main\nEOF\n)"`, `git commit -F - <<'EOF'\r\ngit pull\nEOF`, `git commit -F - <<'EOF'\f\ngit pull\nEOF\ngit stash`,
      `git commit -F - <<'EOF' \ngit pull\nEOF`, `git commit -m "$(cat <<'EOF'\n)"\ngit checkout main\nEOF\n)"`, `sh <<'EOF'\n${body}`, `git commit -m "$(cat <<'EOF'\n${body}\n)" && git pull`,
    ]) expect(never(one, c), c).toBe(true)
    // 그 말은 히어독이 든 커밋 · PR 글 줄에만 붙는다. 붙이든 아니든 판정은 같다
    for (const c of ['git checkout main', `sh <<'EOF'\n${body}`, 'git commit -m x && git pull']) { const v = bash(one, c); expect(v.kind === 'deny' && !v.message.includes(hint), c).toBe(true) }
    // 「허락해도 막는」 목록은 전처럼 본문도 읽는다
    expect(never(one, `git commit -m "$(cat <<'EOF'\ngit push --force\nEOF\n)"`)).toBe(true)
  })
  it('(나) 재현: 읽기만 하는 꼴은 막지 않는다 (전처럼 묻는다)', () => {
    for (const c of ['git checkout --help', 'git checkout -h', 'git clean -n', 'git clean --dry-run', 'git clean -nfd', 'git apply --check x.patch', 'git apply --stat x.patch', 'git rm -n a.txt', 'git mv -n a b', 'git pull --dry-run', 'git rebase --show-current-patch', 'git am --show-current-patch']) {
      expect(bash(one, c), c).toMatchObject({ kind: 'ask', bypass: c })
    }
    for (const c of ['git clean -f -e -n', 'git apply --check --apply x.patch', 'git apply --directory --check x.patch', 'git checkout -h main', 'git pull -n', 'git rebase --show-current-patch --continue']) expect(never(one, c), c).toBe(true)
  })
  it('안내문은 판정이 알아보지 못하는 꼴이 묻기로 남는다고 적는다', () => {
    const refused = CENTRAL_GIT.find((r) => r.verdict === 'deny')!.en
    expect(refused).toContain('Do not reach the same result another way')
    expect(refused).toContain('asks the user')
    expect(refused).not.toContain('from wherever you run it')
  })
})
