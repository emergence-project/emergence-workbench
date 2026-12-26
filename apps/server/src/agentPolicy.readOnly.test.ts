// 읽기 전용 대화의 명령 판정 (할 일 38, 2026-12-26)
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
  it('쓰는 대화의 판정은 그대로다', () => {
    for (const cmd of ["pnpm test && sed -i '' s/a/b/ n.md", 'pnpm test > out.log']) expect(bash({ ...run, write: 'notes', mode: 'edit' }, cmd).kind, cmd).toBe('allow')
  })
})
