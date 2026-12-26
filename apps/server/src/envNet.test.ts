// 명세 138 PR 2: 환경의 네트워크. 처음 값 「모든 사이트」는 판정이 전과 같고, 「적은 사이트만」은 전에 허락하던 것 가운데 목록에 든 것만 남긴다 (느슨해지는 칸이 없다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { APP_RID } from '@rw/core/contract/agentChats'
import type { EnvNet } from '@rw/core/contract/envFolders'
import { judge, type PolicyCtx } from './agentPolicy.js'
import { blockedLog, ledgerFolder, programOf } from './envBlocked.js'
import { ALL_SITES, netNarrowed, normalizeEnvNets, openNet, siteListed, siteOf } from './envNet.js'

const few = (sites: string[], packages = false): EnvNet => ({ all: false, packages, sites })
const HOSTS = ['example.org', 'a.example.org', 'evil-example.org', 'other.net', 'pypi.org', 'localhost', '127.0.0.1', '10.0.0.3', 'nas.local', '']
const RANK = { deny: 0, ask: 1, allow: 2 }

describe('환경의 네트워크', () => {
  const ctxs = ['p', CENTRAL_RID, APP_RID].flatMap((rid) => (['notes', 'read'] as const).flatMap((write) => (['ask', 'edit', 'auto', 'plan'] as const).flatMap((mode) => [true, false].flatMap((web) => [true, false].map((kept): PolicyCtx => ({
    rid, write, mode, planOk: false, scope: rid === APP_RID ? { kind: 'app' } : rid === CENTRAL_RID ? { kind: 'all' } : { kind: 'project' }, repo: '/w/p', readable: [], claimedBy: () => undefined, auto: () => ({ read: true, run: true, web }), always: (k) => kept && k === 'net:other.net',
  }))))))
  const calls = [...HOSTS.map((host) => ['SandboxNetworkAccess', { host }] as const), ...HOSTS.map((h) => ['WebFetch', { url: `https://${h}/a` }] as const), ['WebSearch', { query: 'x' }] as const, ['Bash', { command: 'ls' }] as const, ['Read', { file_path: '/etc/x' }] as const]

  it('「모든 사이트」와 값이 없는 환경은 모든 칸에서 판정이 같다 (C8)', () => {
    for (const c of ctxs) for (const [tool, input] of calls) expect(judge({ ...c, net: () => ALL_SITES }, tool, input), `${c.rid} ${tool} ${JSON.stringify(input)}`).toEqual(judge(c, tool, input))
  })
  it('「적은 사이트만」은 어느 칸에서도 전보다 느슨하지 않고, 목록에 없는 사이트는 카드 없이 거절하며 청하는 길을 알린다', () => {
    for (const c of ctxs) for (const net of [few([]), few(['example.org'], true), few(['*.example.org'])]) for (const [tool, input] of calls) {
      const now = judge({ ...c, net: () => net }, tool, input), was = judge(c, tool, input)
      expect(RANK[now.kind], `${c.rid} ${c.mode} ${tool} ${JSON.stringify(input)}`).toBeLessThanOrEqual(RANK[was.kind])
    }
    const c = ctxs.find((x) => x.rid === 'p' && x.mode === 'auto' && x.auto?.().web && !x.always!('net:other.net'))!, net = () => few(['example.org'])
    expect(judge({ ...c, net }, 'SandboxNetworkAccess', { host: 'example.org' }).kind).toBe('allow')
    for (const [tool, input] of [['SandboxNetworkAccess', { host: 'other.net' }], ['WebFetch', { url: 'https://other.net/a' }]] as const) expect(judge({ ...c, net }, tool, input)).toMatchObject({ kind: 'deny', message: expect.stringContaining('env_request') })
    // 카드에서 이 대화만 허락한 사이트
    expect(judge({ ...c, net, ownSite: (h) => h === 'other.net' }, 'SandboxNetworkAccess', { host: 'other.net' }).kind).toBe('allow')
    // 허락 카드의 「늘」은 사이트 목록을 넓히지 않는다
    expect(judge({ ...c, net, always: (k) => k === 'net:other.net' }, 'SandboxNetworkAccess', { host: 'other.net' }).kind).toBe('deny')
  })
  it('격리된 Codex 대화가 여는 곳은 어느 칸에서도 같은 환경의 Claude 대화가 묻지 않고 접속하는 곳 안이다 (PR 4)', () => {
    const nets = [undefined, ALL_SITES, few([]), few(['example.org'], true), few(['*.example.org']), { ...few(['other.net']), all: true }]
    for (const c of ctxs) for (const net of nets) for (const own of [[], ['other.net']]) {
      const app = c.rid === APP_RID, web = c.auto!().web, open = openNet({ app, web, net, own }), claude = { ...c, always: () => false, net: () => net, ownSite: (h: string) => own.includes(h) }
      // 이 컴퓨터 · 내부 네트워크는 Codex의 문이 따로 막는다 (codexProfile.ts allow_local_binding · 거절 목록)
      for (const host of ['example.org', 'a.example.org', 'evil-example.org', 'other.net', 'pypi.org']) {
        const opened = open.sites === '*' || siteListed(few(open.sites), host), kind = judge(claude, 'SandboxNetworkAccess', { host }).kind
        if (opened) expect(kind, `${c.rid} ${host} ${JSON.stringify([web, net, own])}`).toBe('allow')
        // 좁은 곳은 앱 개발의 「모든 사이트」와 「웹 보기」가 꺼진 대화에서 이 대화만 허락한 사이트뿐이다
        else if (kind === 'allow') expect(web ? app && (net ?? ALL_SITES).all : own.includes(host), `${c.rid} ${host} ${JSON.stringify([web, net, own])}`).toBe(true)
        if (open.search) for (const tool of ['WebFetch', 'WebSearch']) expect(judge(claude, tool, { url: `https://${host}/a`, query: 'x' }).kind).toBe('allow')
      }
      if (app) expect(open.sites).not.toBe('*')
    }
    expect(openNet({ app: true, web: true, net: undefined, own: ['b.org'] }).sites).toEqual(expect.arrayContaining(['b.org', 'pypi.org']))
  })
  it('사이트 이름: 주소에서 호스트만 남기고, 이 컴퓨터 · 내부 네트워크 · 숫자 주소 · 로그인이 든 주소는 받지 않는다', () => {
    expect(['Example.org', 'https://example.org:8443/a?b', 'example.org.', ' a.example.org '].map((s) => siteOf(s))).toEqual(['example.org', 'example.org', 'example.org', 'a.example.org'])
    for (const s of ['localhost', '127.0.0.1', '2130706433', '0x7f.1', '[::1]', '10.0.0.1', 'nas', 'nas.local', 'x.localhost', 'u:p@example.org', '*', '*.org.', '', 'a b.org', '*.example.org']) expect(siteOf(s), s).toBeUndefined()
    expect(siteOf('*.example.org', true)).toBe('*.example.org')
    expect(['a.example.org', 'example.org', 'evilexample.org'].map((h) => siteListed(few(['*.example.org']), h))).toEqual([true, false, false])
    expect([siteListed(few([], true), 'pypi.org'), siteListed(few([]), 'pypi.org')]).toEqual([true, false])
  })
  it('설정 파일의 깨진 값은 넓은 쪽으로 읽지 않는다', () => {
    expect(normalizeEnvNets({ project: { all: 'yes', sites: ['example.org', 'localhost', 3] }, app: null, x: {} })).toEqual({ project: few(['example.org']), app: few([]) })
    expect(normalizeEnvNets(undefined)).toEqual({})
  })
  it('좁혔는지: 모든 사이트에서 목록으로, 사이트나 패키지 관리자를 뺄 때만', () => {
    expect([netNarrowed(ALL_SITES, few([])), netNarrowed(few(['a.org']), few([])), netNarrowed(few([], true), few([]))]).toEqual([true, true, true])
    expect([netNarrowed(few([]), few(['a.org'], true)), netNarrowed(few(['a.org']), ALL_SITES)]).toEqual([false, false])
  })
})

describe('되풀이해 막힌 일의 장부', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-blocked-'))
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
  it('두 번 이상 막힌 것만 환경마다 보이고, 깨진 파일이면 새로 센다', () => {
    fs.writeFileSync(path.join(tmp, 'env-blocked.json'), '{')
    const log = blockedLog(tmp)
    log.add('app', 'python3', '/far'); log.add('app', 'python3', '/far'); log.add('app', 'git', 'app_submit'); log.add('project', 'cat', '/far/x')
    expect(log.often('app')).toMatchObject([{ program: 'python3', place: '/far', count: 2 }]); expect(log.often('project')).toEqual([])
  })
  it('바뀔 때만 쓴다: 같은 날 수가 다 차면 파일을 건드리지 않는다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-blocked-')), file = path.join(dir, 'env-blocked.json'), log = blockedLog(dir)
    try {
      for (let i = 0; i < 100; i++) log.add('app', 'cat', '/far')
      expect(log.often('app')[0]!.count).toBe(99)
      const was = fs.statSync(file); log.add('app', 'cat', '/far'); log.add('app', 'cat', '')
      expect(fs.statSync(file).ino).toBe(was.ino); expect(was.mode & 0o077).toBe(0)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
  it('장부의 자리는 있는 폴더(없으면 부모)로 확인한 벽 밖의 실제 폴더뿐이다', () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ledger-'))), link = path.join(dir, 'link')
    try {
      fs.mkdirSync(path.join(dir, 'real')); fs.writeFileSync(path.join(dir, 'real/secret-name.txt'), ''); fs.symlinkSync(path.join(dir, 'real'), link)
      const at = (p: string, open = false) => ledgerFolder(p, () => open)
      expect([at(link), at(path.join(link, 'secret-name.txt')), at(path.join(link, 'none'))]).toEqual(Array(3).fill(path.join(dir, 'real')))
      expect([at(path.join(dir, 'none/deep')), at(link, true), at('/none-here')]).toEqual([undefined, undefined, undefined])
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
  it('프로그램 이름만 남긴다', () => {
    expect(['cd /a && KEY=s curl https://x', '/usr/bin/python3 -c "s"', '$(secret) x', '', 'A="x token y" cat a', 'A=$(echo token b) cat', 'A="$(a "b token")" cat', 'cd "/a b" && B=\'c d\' git push'].map(programOf)).toEqual(['curl', 'python3', 'shell', 'shell', 'cat', 'shell', 'shell', 'git'])
  })
})
