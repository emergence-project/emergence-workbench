// 클라우드와 이어지는 곳 (명세 154): 고를 수 있나 · 터미널에 넣을 명령 · 열린 대화 알아보기 · 이어 말하기 · 돌아온 PR · 보내면 안 되는 글
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CloudLink, cloudPrs, privateIn, type CloudDeps } from './cloudLink.js'
import { CloudWatch } from './cloudWatch.js'

describe('클라우드에 맡기는 길', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
  const make = (more: Partial<CloudDeps> = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cloud-'))
    dirs.push(dir)
    const accounts: CloudDeps['accounts'] = { state: () => ({ accounts: [{ id: 'a1', login: true }, { id: 'default', login: true, limits: { week: { used: 38.4 } } }] }), env: (id) => ({ CLAUDE_CONFIG_DIR: id === 'default' ? '' : `/accounts/${id}` }) }
    return { dir, link: new CloudLink({ configDir: dir, root: dir, platform: 'darwin', accounts, ...more }) }
  }

  it('이 컴퓨터의 기본 로그인이 있으면 Claude를 고를 수 있고, 없으면 까닭을 준다', () => {
    expect(make().link.choices()[0]).toEqual({ kind: 'claude', state: 'ready', left: 62 })
    const out = { state: () => ({ accounts: [{ id: 'a1', login: true }, { id: 'default', login: false }] }), env: () => ({}) }
    for (const more of [{ accounts: out }, { platform: 'win32' as const }]) expect(make(more).link.choices()[0]).toMatchObject({ state: 'off', why: expect.any(String) })
    const { root: _root, ...noRepo } = make().link['deps']
    expect(new CloudLink(noRepo).ready('claude')).toBe(false)
    expect(make().link.ready('codex')).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('명령은 앱 저장소에서 쓴 글 그대로를 넘기고, 글을 지운 뒤에 다시 돌리면 아무것도 열지 않는다', () => {
    const bin = make().dir, log = path.join(bin, 'log')
    fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\npwd >> '${log}'\nprintf '%s|' "$@" >> '${log}'\n`, { mode: 0o755 })
    const root = path.join(make().dir, 'it\'s $HOME')
    fs.mkdirSync(root)
    const { link } = make({ root }), text = '첫 줄 "따옴표" $(touch x) `ls` \'\n둘째 줄 \\n'
    expect(link.sendOf('c1')).toBeUndefined()
    link.prepare('c1', text)
    const send = link.sendOf('c1')!
    expect(send.text).toBe(text)
    const run = () => { try { execFileSync('/bin/sh', ['-c', send.command], { env: { PATH: `${bin}:/usr/bin:/bin` }, stdio: 'ignore' }) } catch { return false } return true }
    expect(run()).toBe(true)
    expect(fs.readFileSync(log, 'utf8')).toBe(`${fs.realpathSync(root)}\n--cloud|${text}|`)
    link.clear('c1')
    expect(run()).toBe(false)
    expect(fs.readFileSync(log, 'utf8').match(/--cloud/g)).toHaveLength(1)
  })

  describe('열린 대화 알아보기', () => {
    const A = '2026-12-28-0a1b2c3d', B = '2026-12-28-4e5f6a7b', END = '\u001b]7154;\u0007'
    const start = (id: string) => `\u001b]7154;${id}\u0007`
    const view = (n: string) => `Created cloud session: x\r\n\u001b[1mView:\u001b[0m https://claude.ai/code/session_${n}?from=cli&m=0\r\nResume with: claude --teleport session_${n}\r\n`
    const S1 = '01Abc234567890', S2 = '02Def234567890'
    const commandOf = (id: string) => { const { link } = make(); link.prepare(id, 'x'); return link.sendOf(id)!.command }

    it('명령이 도는 동안 나온 주소만 한 번 알아본다. 출력이 어디서 나뉘어도 같다', () => {
      const all = `% ${commandOf(A)}\r\n${start(A)}${view(S1)}${view(S2)}${END}% ${view(S2)}`
      for (let i = 0; i <= all.length; i++) {
        const w = new CloudWatch()
        expect([...w.out(all.slice(0, i)), ...w.out(all.slice(i))], `자른 곳 ${i}`).toEqual([{ chat: A, session: `session_${S1}` }])
      }
      const w = new CloudWatch()
      expect([...all].flatMap((ch) => w.out(ch))).toEqual([{ chat: A, session: `session_${S1}` }])
    })

    it('한 대화의 명령이 도는 동안 다른 대화의 명령을 넣어도 주소가 바뀌지 않는다', () => {
      const w = new CloudWatch(), b = commandOf(B)
      expect(w.out(start(A))).toEqual([])
      w.put(b); w.put('\r')
      expect(w.out(`${b}\r\n`)).toEqual([])
      expect(w.out(view(S1))).toEqual([{ chat: A, session: `session_${S1}` }])
      expect(w.out(`${END}% ${b}\r\n${start(B)}${view(S2)}${END}`)).toEqual([{ chat: B, session: `session_${S2}` }])
      // 둘의 출력이 한꺼번에 와도 저마다의 것이다
      expect(new CloudWatch().out(`${start(A)}${view(S1)}${END}${start(B)}${view(S2)}${END}`).map((o) => o.chat)).toEqual([A, B])
      // 앞의 것이 실패했으면 뒤의 주소가 앞에 붙지 않는다
      expect(new CloudWatch().out(`${start(A)}Error\r\n${END}${start(B)}${view(S2)}${END}`)).toEqual([{ chat: B, session: `session_${S2}` }])
    })

    it('넣은 명령을 지웠거나 실패했거나 멈췄으면, 그 뒤 직접 연 클라우드 대화는 잇지 않는다', () => {
      const w = new CloudWatch(), a = commandOf(A)
      for (const drop of ['\u0015', '\u007f', '\u0003']) {
        w.put(a); w.out(a); w.put(drop); w.put('claude --cloud "x"\r')
        expect(w.out(view(S1))).toEqual([])
      }
      expect(w.out(`${start(A)}Error: not signed in\r\n${END}% claude --cloud x\r\n${view(S1)}`)).toEqual([])
      // Ctrl-Z: 명령이 멈춘 채 프롬프트로 돌아와 뒤 표시가 없다
      w.out(start(A)); w.put('\u001a')
      expect(w.out(view(S1))).toEqual([])
    })

    // 진짜 셸로: 표시를 찍는 것은 셸이다. 맥의 기본 셸(zsh)은 CI의 리눅스에 없을 수 있다
    const shells = ['/bin/sh', '/bin/bash', '/bin/zsh'].filter((s) => fs.existsSync(s))
    it.skipIf(process.platform === 'win32').each(shells)('%s: 성공 · 실패 · Ctrl-C 뒤에 늘 뒤 표시가 온다', async (shell) => {
      const { dir, link } = make()
      link.prepare(A, 'x')
      const { command } = link.sendOf(A)!
      const run = (claude: string, stop: boolean) => new Promise<string>((resolve) => {
        fs.writeFileSync(path.join(dir, 'claude'), `#!/bin/sh\n${claude}\n`, { mode: 0o755 })
        // Ctrl-C는 앞에서 도는 묶음 전체에 간다
        const p = spawn(shell, ['-c', command], { detached: true, env: { PATH: `${dir}:/usr/bin:/bin` }, stdio: ['ignore', 'pipe', 'ignore'] })
        let out = '', sent = false
        p.stdout.on('data', (d: Buffer) => { out += d.toString(); if (stop && !sent && out.includes('ready')) { sent = true; process.kill(-p.pid!, 'SIGINT') } })
        p.on('close', () => resolve(out))
      })
      const ok = await run(`printf 'View: https://claude.ai/code/session_${S1}?from=cli\\n'`, false)
      expect(ok.endsWith(END)).toBe(true)
      expect(new CloudWatch().out(ok)).toEqual([{ chat: A, session: `session_${S1}` }])
      for (const bad of [await run('exit 1', false), await run('echo ready; exec sleep 20', true)]) {
        expect(bad.startsWith(start(A)) && bad.endsWith(END), bad).toBe(true)
        expect(new CloudWatch().out(bad + view(S1))).toEqual([])
      }
    }, 15_000)
  })

  it('이어 말하기는 이 컴퓨터의 기본 로그인으로 빈 폴더에서 부르고, 같은 대화의 답일 때만 됐다고 본다', async () => {
    const say = vi.fn(async (_f: string, _a: string[], _o: { cwd: string; env: NodeJS.ProcessEnv }) => JSON.stringify({ ok: true, session_id: 'session_1', url: 'x' }))
    const { link, dir } = make({ say, cli: () => '/bin/claude' })
    await link.say('claude', 'session_1', '--help 를 고쳐')
    const [file, args, o] = say.mock.calls[0]!
    expect(file).toBe('/bin/claude')
    expect(args).toEqual(['-p', ' --help 를 고쳐', '--cloud', 'session_1', '--output-format', 'json'])
    expect(o.env).not.toHaveProperty('CLAUDE_CONFIG_DIR')
    expect(o.cwd).toBe(path.join(dir, 'cloud-say'))
    await expect(link.say('claude', 'session_2', 'x')).rejects.toThrow()
    await expect(link.say('claude', '--bad id', 'x')).rejects.toThrow()
  })
})

describe('돌아온 PR', () => {
  const pr = (o: object) => ({ number: 5, url: 'https://github.com/o/r/pull/5', body: '설명', state: 'OPEN', isCrossRepository: false, headRefOid: 'h1', isDraft: true, mergeCommit: null, statusCheckRollup: [], ...o })
  it('열린 것을 먼저 고르고, fork의 같은 이름 브랜치는 뺀다', async () => {
    const gh = async () => JSON.stringify([pr({ number: 9, isCrossRepository: true }), pr({ number: 7, state: 'CLOSED' }), pr({ statusCheckRollup: [{ name: 'test', status: 'COMPLETED', conclusion: 'FAILURE' }, { name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' }] })])
    expect(await cloudPrs(gh, '/r')('claude/cloud-1')).toMatchObject({ number: 5, head: 'h1', state: 'OPEN', ci: 'failed', failed: ['test'], draft: true })
    expect(await cloudPrs(async () => JSON.stringify([pr({ isCrossRepository: true })]), '/r')('b')).toBeUndefined()
  })
})

describe('보내면 안 되는 글', () => {
  it('이메일 · 열쇠 · 폴더 경로 · 컴퓨터 주소 · 연구 프로젝트 이름을 찾는다', () => {
    const names = ['sample-project', 'ab']
    for (const x of ['name@example.com 으로', `키는 ghp_${'a'.repeat(30)}`, '/Users/name/x 를 봐', 'studio.example.ts.net 에서', 'Sample-Project의 노트']) expect(privateIn(x, names)).toBeTruthy()
    expect(privateIn('노트 화면의 머리줄이 잘립니다. @모두', names)).toBeUndefined()
  })
  it('두 글자 이름도 찾는다. 라틴 두 글자는 낱말일 때만, 한 글자는 보지 않는다', () => {
    const names = ['AB', '스핀', '격', 'x', ' ']
    for (const x of ['ab의 노트', '(AB) 화면', 'ab-1 폴더', '새스핀 노트', '스핀'.normalize('NFD')]) expect(privateIn(x, names), x).toBeTruthy()
    for (const x of ['table의 머리줄', 'lab 화면', 'ab1 단추', '격자와 x축']) expect(privateIn(x, names), x).toBeUndefined()
  })
  it('홈과 외장 디스크의 경로를 찾는다', () => {
    for (const x of ['~/work/a.md 를 봐', '(~/work)', '경로는 `~/.config/x`', '/Volumes/Disk/data']) expect(privateIn(x, []), x).toBeTruthy()
    for (const x of ['3~/4쪽', '10~20분', '~ 표시', 'docs/about/agents/x.md', '/Volumes 라는 말']) expect(privateIn(x, []), x).toBeUndefined()
  })
})
