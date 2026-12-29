// 읽기 전용 대화의 명령 판정 (할 일 38, 2026-12-26)
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judge, type PolicyCtx } from './agentPolicy.js'

const base: PolicyCtx = { rid: 'p', write: 'read', mode: 'ask', planOk: false, scope: { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined, sandboxed: () => false, sandboxUp: () => false }
const run: PolicyCtx = { ...base, auto: () => ({ read: true, run: true, web: true }) }
const always: PolicyCtx = { ...base, always: () => true }
const bash = (c: PolicyCtx, command: string) => judge(c, 'Bash', { command })

const RUNS = ['pnpm test', 'python3 run.py', './x.sh']
const EDITS = ["sed -i '' s/a/b/ n.md", 'echo x > n.md', 'tee n.md < a.md', 'touch n.md', 'cp a.md b.md', 'mv a.md b.md', 'git commit -am x', 'rm n.md']

describe('읽기 전용 대화의 명령', () => {
  it('파일이나 git을 고치는 줄은 막는다', () => {
    for (const c of [base, run, always]) for (const r of RUNS) {
      for (const e of EDITS) for (const cmd of [`${r} && ${e}`, `${e}; ${r}`, `( ${r}; ${e} )`, `bash -c "${r}; ${e}"`, `echo $(${r}; ${e})`]) expect(bash(c, cmd).kind, cmd).toBe('deny')
      for (const cmd of [`${r} > out.log`, `${r} 2>&1 | tee out.log`]) expect(bash(c, cmd).kind, cmd).toBe('deny')
    }
  })
  it('실행만 하거나, 읽기와 잇거나, 출력을 임시 파일에 받는 줄은 전과 같다', () => {
    for (const r of RUNS) for (const cmd of [r, `${r} 2>&1 | tail -20`, `cd src && ${r}`, `${r}; git status`, `${r} > /dev/null 2>&1`, `${r} > /tmp/x.log 2>&1; tail /tmp/x.log`, `${r} | tee /tmp/x.log`, `mkdir -p /tmp/a && ${r} > "$TMPDIR/x.log"`, `cp a.md /tmp/a.md && ${r}`]) {
      for (const c of [run, always]) expect(bash(c, cmd).kind, cmd).toBe('allow')
      expect(bash(base, cmd).kind, cmd).toBe('ask')
    }
  })
  it('임시 폴더 밖에 쓰는 줄은 묻지 않고 지나가지 않는다', () => {
    for (const cmd of ['TMPDIR=.; pnpm test > $TMPDIR/n.md', 'pnpm test > /tmp/../w/p/n.md', 'pnpm test && cp -t src /tmp/a', 'pnpm test && mv n.md /tmp/n.md', 'pnpm test && ln -s /w/p /tmp/l']) for (const c of [run, always]) expect(bash(c, cmd).kind, cmd).not.toBe('allow')
  })
  it('링크는 쓰는 곳을 적은 줄만 임시 폴더로 본다', () => {
    for (const c of [run, always]) {
      for (const cmd of ['pnpm test; ln -s /tmp/a', 'pnpm test; ln /tmp/a', 'pnpm test; ln -s /tmp/a l', 'pnpm test; ln -s src /tmp/l']) expect(bash(c, cmd).kind, cmd).toBe('deny')
      expect(bash(c, 'ln -s /tmp/a /tmp/b && pnpm test').kind).toBe('allow')
    }
  })
  it('묻던 줄도 파일이나 git을 고치면 막고, 읽기만 하면 전처럼 묻는다', () => {
    for (const c of [base, run, always]) for (const r of ['curl https://example.com', 'git push', 'gh pr merge 3', 'cat /etc/hosts', 'cat ../x']) {
      for (const e of EDITS) for (const cmd of [`${r} && ${e}`, `${e}; ${r}`]) expect(bash(c, cmd).kind, cmd).toBe('deny')
      for (const cmd of [r, `${r} | head`, `${r} > /tmp/x.log`]) expect(bash(c, cmd).kind, cmd).not.toBe('deny')
    }
  })
  it('값을 그대로 적은 변수 정하기가 있어도 $TMPDIR는 임시 폴더다', () => {
    for (const c of [run, always]) {
      for (const cmd of ['CI=1 pnpm test > "$TMPDIR/x.log"', 'CI=1 NODE_ENV=test pnpm test | tee $TMPDIR/x.log', 'CI=1; pnpm test > ${TMPDIR}/x.log']) expect(bash(c, cmd).kind, cmd).toBe('allow')
      for (const cmd of ['TMPDIR=src pnpm test > $TMPDIR/x', 'TMPDIR=src; pnpm test > $TMPDIR/x', 'CI=1 TMPDIR=src; pnpm test > $TMPDIR/x', 'T\\\nMPDIR=src; pnpm test > $TMPDIR/x', 'IFS=/; pnpm test > $TMPDIR/x', 'CI=1; export TMPDIR=src; pnpm test > $TMPDIR/x', 'CI=$HOME; pnpm test > $CI/x']) expect(bash(c, cmd).kind, cmd).not.toBe('allow')
    }
  })
  it('읽기 줄의 출력을 임시 파일에 받는 것은 읽기다 (12/28)', () => {
    for (const c of [base, run, always]) for (const r of ['git log', 'ls', 'cat a.md', 'grep -rn x src | sort']) {
      for (const cmd of [`${r} > /tmp/x.log`, `${r} >> /tmp/x.log 2>&1`, `${r} > "$TMPDIR/x.log"`, `${r} | tee /tmp/x.log | head`, `${r} > /tmp/x.log; head -50 /tmp/x.log`]) expect(bash(c, cmd).kind, cmd).toBe('allow')
      // 받는 곳이 임시 폴더가 아니거나 다른 편집이 붙으면 전처럼 막는다
      for (const cmd of [`${r} > n.md`, `${r} | tee n.md`, `${r} > /tmp/x > n.md`, `${r} | tee /tmp/x n.md`, `${r} > $X/x`, `TMPDIR=src; ${r} > $TMPDIR/x`, `${r} > /tmp/r/.git/config`, `cp a.md /tmp/a; ${r} > /tmp/x`, `ln -s /w/p /tmp/l; ${r} > /tmp/l/x`]) expect(bash(c, cmd).kind, cmd).toBe('deny')
      for (const e of EDITS) for (const cmd of [`${r} > /tmp/x && ${e}`, `${r} > /tmp/x $(${e})`]) expect(bash(c, cmd).kind, cmd).toBe('deny')
    }
    for (const cmd of ['sort -o n.md a.md > /tmp/x', 'git diff --output=n.md > /tmp/x', 'find . -fprint n.md > /tmp/x', 'find . -delete > /tmp/x', 'git stash > /tmp/x', 'git fetch > /tmp/x']) expect(bash(run, cmd).kind, cmd).toBe('deny')
    // 독립 검토가 찾은 꼴: zsh 꼬리표 · -로 시작하는 tee의 이름 · 무늬 · 아래 폴더 · 앱의 파일 · 비밀의 사본 · 글자 속의 >
    for (const cmd of ['git log > /tmp/n.md(:t)', 'git log > "/tmp/n.md"(:t)', 'git log > /tmp/n.md\\\n(:t)', 'git log | tee /tmp/n.md(:t)', 'git log | tee /tmp/x -n.md', 'git log | tee /tmp/x -- -n.md', 'git log | tee > /tmp/x -n.md', 'git log > /tmp/*', 'git log > /tmp/../w/p/n.md', 'git log > /tmp/r/config', 'git log > /tmp/r/.gi?/config', 'echo x > /tmp/claude-settings-1.json', 'cat a.md > /tmp/zz\u00a0/../../w/p/n.md', 'cat .env > /tmp/y', "sed 'w > /tmp/x' a.md"]) for (const c of [base, run, always]) expect(bash(c, cmd).kind, cmd).not.toBe('allow')
    // 받은 파일을 돌리는 줄과 폴더 밖을 읽는 줄은 묻는다
    for (const cmd of ['echo x > /tmp/s; sh /tmp/s', 'ls | tee /tmp/s | sh', "echo 'w n.md' > /tmp/s; sed -n -f /tmp/s a.md", 'cat /etc/hosts > /tmp/x']) expect(bash(base, cmd).kind, cmd).toBe('ask')
  })
  it('프로젝트가 /tmp 아래여도 그 안에 받는 줄은 막는다', () => {
    const c = { ...run, repo: '/tmp/w/p' }
    for (const cmd of ['git log > /tmp/w/p/n.md', 'git log > /tmp/W/P/n.md', 'git log > /tmp/w/?/n.md', 'git log > /tmp/{w,x}/p/n.md', 'git log | tee /tmp/w/?/n.md']) expect(bash(c, cmd).kind, cmd).not.toBe('allow')
    expect(bash(c, 'git log > /tmp/x.log').kind).toBe('allow')
  })
  it('폴더가 임시 폴더 자체여도 막고, 앱이 임시 폴더에 둔 파일은 대소문자를 바꿔 적어도 막는다', () => {
    const tmp = fs.realpathSync(process.env.TMPDIR ?? '/tmp'), slashTmp = fs.realpathSync('/tmp')
    if (process.env.TMPDIR) for (const c of [{ ...run, repo: tmp }, { ...run, readable: [tmp] }]) for (const cmd of ['git log > $TMPDIR/n.md', 'git log | tee "${TMPDIR}/n.md"']) expect(bash(c, cmd).kind, cmd).toBe('deny')
    for (const cmd of ['git log > /tmp/n.md', 'git log | tee /tmp/n.md']) expect(bash({ ...run, repo: slashTmp }, cmd).kind, cmd).toBe('deny')
    if (process.platform === 'darwin') for (const repo of ['/private/TMP', '/Private/tmp']) expect(bash({ ...run, repo }, 'git log > /tmp/n.md').kind, repo).not.toBe('allow')
    for (const cmd of ['echo x > $TMPDIR/CLAUDE-settings-1.json', 'echo x | tee /tmp/Claude-x', 'echo x > /tmp/RW-x']) expect(bash(run, cmd).kind, cmd).toBe('deny')
  })
  it('읽기만 묻는 대화는 임시 파일에 받는 읽기도 묻고, 계획 승인 전은 전처럼 막는다', () => {
    expect(bash({ ...base, auto: () => ({ read: false, run: false, web: false }) }, 'git log > /tmp/x.log')).toMatchObject({ kind: 'ask', does: 'read' })
    for (const write of ['notes', 'read'] as const) expect(bash({ ...base, write, mode: 'plan' }, 'git log > /tmp/x.log').kind).toBe('deny')
  })
  it('쓰는 대화의 판정은 그대로다', () => {
    for (const cmd of ["pnpm test && sed -i '' s/a/b/ n.md", 'pnpm test > out.log']) expect(bash({ ...run, write: 'notes', mode: 'edit' }, cmd).kind, cmd).toBe('allow')
  })
})
