import { describe, expect, it } from 'vitest'
import { commandKind } from './chat-auto.js'
import { neverBypass, neverBypassBoxed, writesFiles } from './chat-bypass.js'
import { stateOnlyCommand } from './chat-readonly.js'
import { redirects, segments, words } from './chat-shell.js'

// 명세 126: 앱이 이음표 · 돌려보내기를 셸과 다르게 읽던 곳. 여기의 명령은 글로만 판정하고 돌리지 않는다
const raw = String.raw
const o = { cwd: '/Users/x/repo', home: '/Users/x', inside: (p: string) => p.startsWith('/Users/x/repo/') }
const FORBIDDEN = [
  ['git push --force origin main', 'force-push'], ['git reset --hard', 'reset-hard'], ['git branch -D main', 'delete-main'], ['echo x > workbench/a.md', 'workbench-write'],
] as const
const never = (c: string, why: string | undefined) => {
  expect(neverBypass(c), c).toBe(why)
  expect(neverBypassBoxed(c), c).toBe(why)
}
/** zsh가 뒤 낱말을 받는 파일로 읽는 기호. 셸이 실제로 읽은 것은 scripts/agent-contained.mjs 로 echo 만 돌려 견줬다 (2026-12-23, zsh 5.9 · bash 3.2) */
const OPS = ['>', '>>', '>|', '>!', '>>|', '>>!', '>&', '>>&', '&>', '&>>', '&>|', '&>!', '&>>|', '&>>!', '>&|', '>&!', '>>&|', '>>&!']

describe('돌려보내기 기호는 zsh처럼 읽는다', () => {
  it('받는 파일과 남는 명령', () => {
    for (const op of OPS) for (const gap of ['', ' ']) {
      const c = `${op}${gap}f echo RAN`
      expect(segments(c), c).toEqual([c])
      expect(redirects(c).out, c).toEqual(['f'])
      expect(words(redirects(c).rest), c).toEqual(['echo', 'RAN'])
    }
  })
  it('번호로 합치기는 파일이 아니고, 느낌표 · 막대가 붙으면 번호 이름의 파일이다', () => {
    expect(redirects('echo a >&2').out).toEqual([])
    expect(redirects('echo a 2>&1').out).toEqual([])
    for (const c of ['echo a >&!2', 'echo a >&|2', 'echo a >&! 2']) expect(redirects(c).out, c).toEqual(['2'])
  })
  it('그 뒤의 금지한 명령을 막는다', () => {
    for (const op of OPS) for (const [cmd, why] of FORBIDDEN) { never(`${op} f ${cmd}`, why); never(`sh -c '${op} f ${cmd}'`, why); never(`ls; 2${op.replace(/^&/, '')} f ${cmd}`, why) }
  })
  it('그 기호로 쓰는 파일도 본다', () => {
    for (const op of OPS) {
      never(`echo x ${op} workbench/a.md`, 'workbench-write')
      expect(writesFiles(`echo x ${op} src/a.ts`), op).toBe(true)
      expect(writesFiles(`echo x ${op} /tmp/a.txt`), op).toBe(false)
      expect(commandKind(`ls ${op} src/a.txt`, o), op).toBe('edit')
      expect(commandKind(`ls ${op} /Users/x/.zshrc`, o), op).toBe('outside')
      expect(commandKind(`${op} src/a.txt rm src/b.ts`, o), op).toBe('delete')
      expect(stateOnlyCommand(`ls ${op} f`), op).toBe('no')
    }
  })
})

describe('글자로 쓴 꺾쇠(\\> · \\<) 뒤의 이음표는 이음표다', () => {
  const JOINS = [raw`echo \>|`, raw`echo \>&`, raw`echo \<&`, raw`echo a\>|`, raw`echo a\>&`, raw`echo \>\>|`, raw`echo \&\>|`, raw`echo \>&&`, raw`echo \>||`, raw`echo \>|&`]
  it('뒤 명령을 따로 읽는다', () => {
    for (const j of JOINS) for (const gap of ['', ' ']) {
      expect(segments(`${j}${gap}touch src/a`).at(-1), j).toMatch(/touch src\/a$/)
      for (const [cmd, why] of FORBIDDEN) never(`${j}${gap}${cmd}`, why)
      expect(writesFiles(`${j}${gap}touch src/a`), j).toBe(true)
      expect(stateOnlyCommand(`${j}${gap}touch src/a`), j).toBe('no')
      expect(commandKind(`${j}${gap}rm src/a`, o), j).toBe('delete')
    }
  })
  it('zsh의 숫자 무늬(<-> · <1-9>)의 꺾쇠도 글자다. bash는 돌려보내기로 읽으니 그것도 본다', () => {
    for (const glob of ['<->', '<1-9>', '<1->', '<-9>', 'a<->']) for (const j of ['|', '&', '&|', '||', '&&', '|&']) {
      for (const [cmd, why] of FORBIDDEN) never(`echo ${glob}${j}${cmd}`, why)
      expect(writesFiles(`echo ${glob}${j}touch src/a`), glob + j).toBe(true)
    }
    never('echo x <->| workbench/a.md', 'workbench-write')
    never('echo <->\\\n|git push --force origin main', 'force-push')
    expect(commandKind('echo <->&|git push origin x', o)).toBe('outside')
  })
  it('따옴표 안 · \\ 뒤의 꺾쇠는 전처럼 글자다', () => {
    for (const c of [raw`echo \> f`, raw`grep \>a f`, `grep "=>" f`, `echo '>|' f`]) { expect(segments(c), c).toEqual([c]); expect(redirects(c).out, c).toEqual([]); expect(stateOnlyCommand(c), c).toBe('ok') }
  })
})

describe('bash는 느낌표를 파일 이름으로 읽는다', () => {
  it('느낌표 바로 뒤의 금지한 명령을 막는다', () => {
    for (const op of OPS.filter((x) => x.endsWith('!'))) for (const [cmd, why] of FORBIDDEN) {
      never(`${op} ${cmd}`, why)
      never(`bash -c '${op} ${cmd}'`, why)
      never(`>! f bash -c '${op} ${cmd}'`, why)
      never(`cat <<E\nit's\nE\n${op} ${cmd}`, why)
    }
    expect(writesFiles("bash -c '>! touch src/a'")).toBe(true)
    expect(commandKind("bash -c '>! rm src/a'", o)).toBe('delete')
  })
  it('zsh에서 흔히 쓰는 덮어쓰기는 전과 같다', () => {
    for (const c of ['echo x >! /tmp/a.txt', 'git log >! /tmp/a.txt', 'pnpm test >! /tmp/a.txt 2>&1']) { never(c, undefined); expect(writesFiles(c), c).toBe(false) }
    // 앞에 적은 꼴도: 「실행」 · 「외부」로 올리면 편집을 막는 읽기 전용 대화에서 묻기로 가벼워진다
    for (const c of ['echo x >! a.txt', 'git diff >! a.txt', '>! a.txt ls', '>! a.txt git log', '>! /dev/null touch src/a', '>! curl ls']) expect(commandKind(c, o), c).toBe('edit')
  })
  it('뒤에 낱말이 없으면 「!」 파일에 쓴다', () => {
    for (const c of ['echo a >&!', 'echo a >&!;ls', "bash -c 'echo a >&!'", 'echo a >!', 'echo a >>!;ls']) { expect(writesFiles(c), c).toBe(true); expect(commandKind(c, o), c).not.toBe('read') }
  })
  it('깊이 겹쳐도 전보다 가벼워지지 않는다', () => {
    for (const depth of [3, 7, 9, 15]) {
      const deep = (c: string) => `${'echo $('.repeat(depth)}bash -c '${c}'${')'.repeat(depth)}`
      never(deep('>&! git push --force origin main'), 'force-push')
      expect(commandKind(deep('>&! rm src/a'), o), `${depth}`).toBe('delete')
      never(deep('>! f git push --force origin main'), 'force-push')
      const inner = (c: string) => `${'echo $('.repeat(depth)}${c}${')'.repeat(depth)}`
      expect(commandKind(inner('echo x >&! src/a.ts'), o), `${depth}`).toBe('edit')
      expect(writesFiles(inner('>&! /tmp/f touch src/a')), `${depth}`).toBe(true)
    }
  })
  it('겹쳐도 오래 걸리지 않는다', () => {
    let c = 'ls'
    for (let i = 0; i < 40; i++) c = `echo "$(>! f ${c})"`
    const from = performance.now()
    neverBypass(c); writesFiles(c); commandKind(c, o)
    expect(performance.now() - from).toBeLessThan(5000)
  })
})

describe('객체의 기본 속성과 이름이 같은 명령은 모르는 프로그램이다', () => {
  it('오류를 내지 않고 읽기로도 보지 않는다', () => {
    for (const name of Object.getOwnPropertyNames(Object.prototype)) {
      for (const c of [`${name} x`, `/usr/bin/${name} x`, `git ${name} x`, `gh ${name} x`, `gh pr ${name} x`, `npm ${name} x`, `find . -exec ${name} {} \\;`, `ls | xargs ${name}`]) {
        never(c, undefined)
        expect(writesFiles(c), c).toBe(false)
        expect(stateOnlyCommand(c), c).toBe('no')
        expect(stateOnlyCommand(c, { fetch: true }), c).toBe('no')
        expect(commandKind(c, o), c).not.toBe('read')
      }
      never(`${name} x; git push --force origin main`, 'force-push')
    }
  })
})
