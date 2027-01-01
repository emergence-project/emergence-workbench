// 명세 138 PR 1: 폴더 밖이라 막힌 답에 붙이는 한 줄과, 실행기가 벽이 선 대화에만 그것과 읽기 벽을 넘기는가. SDK · 격리 · 벽 만들기는 가짜다.
// 실제 Claude Code가 이 훅의 말을 모델에게 넘기는지는 .agents/notes/2026-12-25-spec-138-read-walls.md의 방법으로 따로 돌려 본다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { HookCallbackMatcher, HookInput, Options } from '@anthropic-ai/claude-agent-sdk'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Wall } from './envFolders.js'
import type { RunEvent } from './agentRun.js'

const seen = vi.hoisted(() => ({ init: undefined as string | undefined,options: undefined as Options | undefined, cache: undefined as string | undefined, wall: undefined as Wall | undefined, up: true, text: '', failed: true }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (o: { options?: Options }) => (seen.options = o.options, {
    async *[Symbol.asyncIterator]() {
      if (seen.init) yield { type: 'system', subtype: 'init', session_id: seen.init }
      yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: seen.text, is_error: seen.failed }] } }
      yield { type: 'result', subtype: 'success', is_error: false, duration_ms: 1, usage: {}, modelUsage: {} }
    },
    setMaxThinkingTokens: async () => undefined, interrupt: async () => undefined, stopTask: async () => undefined, close: () => undefined,
  }),
}))
vi.mock('./agentSandbox.js', async (load) => ({ ...await load<typeof import('./agentSandbox.js')>(), readRules: () => [], sandboxForRun: async () => ({ enabled: true, failIfUnavailable: seen.up, filesystem: { allowWrite: [], denyWrite: ['/x/hooks'], denyRead: [] } }) }))
vi.mock('./envFolders.js', async (load) => ({ ...await load<typeof import('./envFolders.js')>(), wallForRun: async (_i: unknown, _c: string, _s: string, cache?: string) => { seen.cache = cache; return seen.wall } }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
vi.mock('./agentSpend.js', () => ({ noteClaudeSpend: () => undefined }))

const { claudeAgentRunner } = await import('./agentRunner.js')
const { wallHooks } = await import('./agentWallNotice.js')
const { PLANS_DIR } = await import('./planNotice.js')

describe.skipIf(process.platform === 'win32')('막힌 답의 한 줄 (명세 138)', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-notice-'))), cwd = path.join(tmp, 'p'), lib = path.join(tmp, 'lib')
  for (const d of [cwd, lib, path.join(tmp, 'config')]) fs.mkdirSync(d)
  afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true }) })
  // 격리된 대화에서 돌려도 같게: 밖에서 물려받은 임시 폴더를 지운다
  beforeEach(() => { vi.stubEnv('CLAUDE_CODE_TMPDIR', undefined); vi.stubEnv('RW_CONFIG_DIR', path.join(tmp, 'config')); vi.stubEnv('RW_AGENT_CACHE_DIR', path.join(tmp, 'cache')); Object.assign(seen, { init: undefined, options: undefined, cache: undefined, wall: undefined, up: true, failed: true, text: 'cat: /x: Operation not permitted' }) })

  const base = { session_id: 's', transcript_path: '', cwd, tool_use_id: 'x' }
  const call = async (m: HookCallbackMatcher, h: HookInput) => {
    const r = await m.hooks[0]!(h, 'x', { signal: new AbortController().signal })
    return 'hookSpecificOutput' in r && r.hookSpecificOutput && 'additionalContext' in r.hookSpecificOutput ? r.hookSpecificOutput.additionalContext : undefined
  }

  it('읽기 도구: 폴더 밖을 읽으려 할 때만 알리고, 막거나 허락하지는 않는다', async () => {
    const { before } = wallHooks(cwd, [lib])
    const ask = (tool_name: string, tool_input: object) => call(before, { ...base, hook_event_name: 'PreToolUse', tool_name, tool_input })
    fs.symlinkSync(tmp, path.join(cwd, 'out'))
    for (const p of [path.join(tmp, 'far/a'), '~/x', '../far/a', path.join(cwd, 'out/far')]) expect(await ask('Read', { file_path: p }), p).toMatch(/env_request.*want "read"/)
    expect(await ask('Glob', { pattern: `${tmp}/far/**/*.md` })).toContain('env_request')
    for (const p of [path.join(cwd, 'a'), path.join(lib, 'b'), 'a/b']) expect(await ask('Read', { file_path: p }), p).toBeUndefined()
    expect(await ask('Grep', { pattern: 'x' })).toBeUndefined()
    const r = await before.hooks[0]!({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/x' } }, 'x', { signal: new AbortController().signal })
    expect(JSON.stringify(r)).not.toContain('permissionDecision')
  })
  // 12/26 피드백: 실제로는 읽히는데 「막혔다」고 알려, 에이전트가 제 도구 출력과 기록을 읽지 않고 같은 명령을 다시 돌렸다
  it('읽기 도구: 이 대화의 도구 출력과 기록에는 막혔다고 알리지 않고 장부에도 세지 않는다. 다른 세션의 것에는 알린다', async () => {
    const acct = path.join(tmp, 'acct'), SID = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0', OTHER = '11111111-2222-4333-8444-555555555555', at = path.join(acct, 'projects/-w-p')
    for (const s of [SID, OTHER]) { fs.mkdirSync(path.join(at, s, 'tool-results'), { recursive: true }); fs.writeFileSync(path.join(at, `${s}.jsonl`), '') }
    seen.wall = wall
    const told: string[][] = []
    await run({ sessionId: SID, env: { CLAUDE_CONFIG_DIR: acct }, onBlocked: (...x: string[]) => { told.push(x) } })
    const ask = (tool_name: string, tool_input: object) => call(seen.options!.hooks!.PreToolUse![0]!, { ...base, hook_event_name: 'PreToolUse', tool_name, tool_input })
    expect(await ask('Read', { file_path: path.join(at, SID, 'tool-results/a.txt') })).toBeUndefined()
    expect(await ask('Grep', { pattern: 'x', path: path.join(at, `${SID}.jsonl`) })).toBeUndefined()
    expect(told).toEqual([])
    for (const p of [path.join(at, `${OTHER}.jsonl`), path.join(at, OTHER, 'tool-results/a.txt'), path.join(acct, '.credentials.json')]) expect(await ask('Read', { file_path: p }), p).toContain('env_request')
    // /clear 뒤: init이 알린 새 세션을 따른다
    seen.init = OTHER
    await run({ sessionId: SID, env: { CLAUDE_CONFIG_DIR: acct } })
    expect(await ask('Read', { file_path: path.join(at, `${OTHER}.jsonl`) })).toBeUndefined()
    expect(await ask('Read', { file_path: path.join(at, `${SID}.jsonl`) })).toContain('env_request')
  })
  it('셸: 실패한 답이 격리가 막은 것일 때만 알리고, 성공한 명령과 다른 실패에는 알리지 않는다', async () => {
    const { after } = wallHooks(cwd, [lib])
    const done = (text: string) => call(after, { ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: {}, tool_response: { stdout: text, stderr: '' } })
    const failed = (error: string) => call(after, { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: {}, error })
    for (const x of ['cat: a: Operation not permitted', 'PermissionError: [Errno 1] Operation not permitted', "EPERM: operation not permitted, open 'a'"]) { expect(await done(x)).toBeUndefined(); expect(await failed(x)).toContain('env_request') }
    for (const x of ['ok', 'cat: a: No such file or directory', 'Exit code 1']) { expect(await done(x)).toBeUndefined(); expect(await failed(x)).toBeUndefined() }
  })

  it('셸: 길은 하나만 알린다. 앱 도구가 맡는 일은 그 도구, 읽기만 열린 폴더는 수정 청하기, 작업 폴더 안은 멈추기, 사이트는 사이트 청하기', async () => {
    const say = (kind: 'app' | 'central' | 'project', command: string, error: string, o: string[][] = []) => call(wallHooks(cwd, [lib], { kind, onBlocked: (...x) => o.push(x) }).after, { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command }, error })
    const far = 'cat: /far/a.md: Operation not permitted'
    for (const [kind, command, tool] of [['app', 'git push origin x', 'app_submit'], ['app', 'cd /w && gh pr merge 1', 'app_merge'], ['app', 'gh pr close 1', 'pr_close'], ['central', 'gh pr close 1', 'pr_close'], ['app', 'gh pr comment 1 -b x', 'pr_comment'], ['central', 'gh pr comment 1 -b x', 'pr_comment'], ['central', 'gh pr list', 'github_read'], ['project', 'git push', 'confirm_ask']] as const) {
      const r = await say(kind, command, far); expect(r, command).toContain(tool); expect(r, command).toContain('does not have that tool, tell the user'); expect(r, command).not.toContain('env_request')
    }
    // 로그인 파일이 가려져 실패한 push도 앱 도구로 잇는다. 그 밖의 로그인 실패에는 붙이지 않는다
    const login = "fatal: could not read Username for 'https://github.com': terminal prompts disabled"
    expect(await say('app', 'git push origin x', login)).toContain('app_submit')
    // gh는 설정 파일을 읽지 못해 끝난다: 그 폴더를 청하지 않고 앱 도구로 잇는다
    const gh = 'open /far/.config/gh/config.yml: operation not permitted'
    for (const [c, tool] of [['gh pr create --fill', 'app_submit'], ['gh api repos/a/b', 'github_read']] as const) { const r = await say('app', c, gh); expect(r, c).toContain(tool); expect(r, c).not.toContain('env_request') }
    // 찾는 말 · 커밋 글에 든 낱말은 돈 명령이 아니다: 막힌 폴더를 알린다
    for (const c of ['grep -rn "git push" /far/a.md', 'cat /far/a.md; echo "gh pr merge"', 'git commit -m "gh pr merge"', 'timeout 60 grep "git push" /far/a.md']) { const r = await say('app', c, far); expect(r, c).toContain('env_request'); expect(r, c).not.toMatch(/app_\w+|github_read/) }
    expect(await say('app', 'for i in 1; do GH_PAGER=cat gh pr view 3; done', gh)).toContain('github_read')
    for (const c of ['/usr/bin/git push origin x', '(git push origin x)', 'if git push; then echo; fi', 'if ! git push; then echo; fi', 'env A=b git push', 'env -i git push', 'timeout 60 git push', 'timeout -k 5 1.5m git push', 'command git push', 'env timeout 60 git push']) expect(await say('app', c, login), c).toContain('app_submit')
    expect(await say('project', 'git clone https://github.com/a/b', login)).toBeUndefined()
    expect(await say('project', 'cat /far/a.md', far)).toMatch(/refused \/far\/a\.md.*want "read"/)
    expect(await say('project', 'touch x', `touch: ${lib}/x: Operation not permitted`)).toMatch(/want "write" \(/)
    const own = await say('project', 'x', `${cwd}/.git/hooks/a: Operation not permitted`); expect(own).toContain('tell the user'); expect(own).not.toContain('env_request')
    const net = await say('project', 'curl https://example.org/a', 'curl: (56) CONNECT tunnel failed, response 403'); expect(net).toMatch(/connect to example\.org.*want "site"/)
    expect(await say('project', 'curl https://example.org/a', 'curl: (22) The requested URL returned error: 403')).toBeUndefined()
  })

  // 명세 136 C7: 격리 안의 pip은 맥의 인증서 확인 서비스에 닿지 못해 실패한다. 확인을 끄지 않고 되는 길을 알린다
  it('셸: 인증서 확인 서비스에 닿지 못한 실패에는 인증서 확인을 끄지 않는 길을 알린다', async () => {
    const { after } = wallHooks(cwd, [lib]), o: string[][] = []
    const failed = (error: string) => call(wallHooks(cwd, [lib], { kind: 'project', onBlocked: (...x) => o.push(x) }).after, { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'pip install x' }, error })
    const r = await failed("Could not fetch URL https://pypi.org/simple/x/: There was a problem confirming the ssl certificate: ('OSStatus -26276',) - skipping")
    expect(r).toContain('legacy-certs'); expect(r).toContain('uv'); expect(r).toContain('Never turn certificate checking off'); expect(r).not.toContain('env_request')
    expect(o).toEqual([])
    expect(await failed('SSLCertVerificationError: certificate has expired')).toBeUndefined()
    // 검토 (12/25): 출력의 끝만 남긴 명령에는 그 오류 번호가 없다. pip이 색인을 읽지 못한 끝 줄로도 같은 길을 알린다
    const cut = 'ERROR: Could not find a version that satisfies the requirement x (from versions: none)\nERROR: No matching distribution found for x'
    const tail = await failed(cut)
    expect(tail).toContain('legacy-certs'); expect(tail).toContain('OSStatus -26276'); expect(tail).toContain('Never turn certificate checking off')
    const other = (command: string, error: string) => call(wallHooks(cwd, [lib]).after, { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command }, error })
    expect(await other('npm install x', cut)).toBeUndefined()
    expect(await other('.venv/bin/python -m pip install x', cut)).toContain('legacy-certs')
    expect(await other('pip install x', 'ERROR: Could not find a version that satisfies the requirement x (from versions: 1.0, 2.0)')).toBeUndefined()
    expect(after).toBeDefined()
  })
  it('같은 자리가 되풀이해 막히면 멈추라고 하고, 장부에는 프로그램 이름과 자리만 센다', async () => {
    const seenBy: string[][] = [], { after } = wallHooks(cwd, [lib], { kind: 'project', onBlocked: (...x) => seenBy.push(x) }), far = path.join(tmp, 'far')
    fs.mkdirSync(far)
    const go = (command: string, error = `PermissionError: [Errno 1] Operation not permitted: '${far}/a.csv'`) => call(after, { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command }, error })
    expect(await go('KEY=secret python3 run.py --token secret')).not.toContain('Stop trying')
    expect(await go('python3 run.py')).toContain('refused 2 times in this conversation. Stop trying')
    expect(seenBy).toEqual([['python3', far], ['python3', far]])
    // 없는 자리 · 벽 안 · 경로 꼴이 아닌 글은 적지 않고, 사이트는 호스트만 적는다
    seenBy.length = 0
    for (const p of ['/none-here/deep/x', `${lib}/x`, `${far}/a\u202eb`, `${far}/${'a'.repeat(400)}`]) await go('cat x', `cat: ${p}: Operation not permitted`)
    expect(seenBy).toEqual([])
    await go('curl https://user:secret@example.org/path?key=secret', 'curl: (56) CONNECT tunnel failed, response 403'); await go('curl http://127.0.0.1:1/a', 'curl: (56) CONNECT tunnel failed, response 403')
    expect(seenBy).toEqual([['curl', 'example.org']])
  })

  const run = async (over: object = {}) => {
    const out: RunEvent[] = [], start = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
    for await (const e of start({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd, extraDirs: [lib], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...over })) out.push(e)
    return { o: seen.options!, text: out.flatMap((e) => (e.type === 'toolDone' ? [e.text] : []))[0]! }
  }
  const wall: Wall = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [lib, '/x/w'], rules: ['Read(//x)'], open: [cwd, lib], write: [] }

  it('벽이 선 대화: 읽기 벽 · 훅 · 도구 캐시를 넘기고, 사용자가 보는 명령 결과에도 한 줄을 붙인다', async () => {
    seen.wall = wall
    const { o, text } = await run()
    expect(o.additionalDirectories).toEqual(wall.dirs)
    expect(o.settings).toEqual({ permissions: { blockReadsOutsideWorkingDirectories: true } })
    // 벽 훅은 그대로(앞 · 실패 뒤만), 끝난 뒤(PostToolUse)에는 카드 없이 지나간 계획의 알림만 더해진다 (12/25)
    expect(Object.keys(o.hooks ?? {}).sort()).toEqual(['PostToolUse', 'PostToolUseFailure', 'PreToolUse'])
    expect(o.hooks?.PreToolUse).toHaveLength(1); expect(o.hooks?.PostToolUseFailure).toHaveLength(1)
    expect(o.hooks?.PostToolUse?.map((m) => m.matcher)).toEqual(['ExitPlanMode'])
    expect(seen.cache).toBeDefined(); expect(seen.cache).toBe(o.env!.RW_LEAN_DIR)
    expect(text).toMatch(/Operation not permitted\n.*(환경|Environments)/)
    seen.failed = false; expect((await run()).text).toBe(seen.text)
    seen.text = 'ok'; expect((await run()).text).toBe('ok')
  })
  // 명세 136 C5 · C7: 파일 쓰기 도구는 격리가 실제로 걸린 쓰는 프로젝트 대화에만 주고, 그 셸은 파이썬 캐시의 자리를 받는다
  it('파일 쓰기 도구: 격리가 걸린 쓰는 프로젝트 대화에만 주고, 중앙 · 읽기 전용 · 격리를 띄우지 못한 대화에는 주지 않는다', async () => {
    const tools = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'], given = (o: Options) => tools.filter((t) => !o.disallowedTools?.includes(t))
    const open = (await run({ fileWrites: true })).o
    expect(given(open)).toEqual(tools)
    for (const k of ['PIP_CACHE_DIR', 'UV_CACHE_DIR']) expect(open.env![k]!.startsWith(`${open.env!.RW_LEAN_DIR}${path.sep}`), k).toBe(true)
    expect(open.env).not.toHaveProperty('MPLCONFIGDIR')
    expect(given((await run()).o)).toEqual([])
    for (const o of [{ central: true }, { write: 'read' }]) expect(given((await run({ fileWrites: true, ...o })).o), JSON.stringify(o)).toEqual([])
    seen.up = false
    const down = (await run({ fileWrites: true })).o
    expect(given(down)).toEqual([])
    expect(given((await run({ appChat: 'c' })).o)).toEqual(tools)
  })
  // 검토의 높음 (12/25): 판정이 볼 막는 자리는 실행기가 실제로 건 격리에서 그대로 넘긴다 (벽이 없어도)
  it('실행기는 실제로 건 격리가 쓰기를 막는 자리를 판정에 알린다', async () => {
    const told: unknown[][] = []
    await run({ fileWrites: true, onSandbox: (...a: unknown[]) => { told.push(a) } })
    expect(told).toEqual([[true, true, undefined, ['/x/hooks']]])
    expect(seen.options?.sandbox?.filesystem?.denyWrite).toEqual(['/x/hooks'])
  })
  it('격리를 띄우지 못하거나 벽이 없는 대화는 전과 같다: 읽기 벽도 벽 훅도 없고, 결과를 바꾸지 않는다 (C8)', async () => {
    for (const [w, up] of [[undefined, true], [wall, false]] as const) {
      Object.assign(seen, { wall: w, up })
      const { o, text } = await run()
      expect(o.additionalDirectories).toEqual([lib]); expect(o.settings).toBeUndefined(); expect(o.hooks?.PreToolUse).toBeUndefined(); expect(o.hooks?.PostToolUseFailure).toBeUndefined()
      expect(o.hooks?.PostToolUse?.map((m) => m.matcher)).toEqual(['ExitPlanMode']) // 카드 없이 지나간 계획의 알림만 (12/25)
      expect(o.disallowedTools).not.toContain('Read(//x)'); expect(o.env!.CLAUDE_CODE_TMPDIR).toBeUndefined()
      expect(text).toBe(seen.text)
    }
    const app = (await run({ appChat: 'c' })).o.hooks
    expect(Object.keys(app ?? {})).toEqual(['PostToolUse'])
    expect(app?.PostToolUse?.map((m) => m.matcher)).toEqual(['Read|Edit|Write|MultiEdit', 'Write|Edit|MultiEdit|NotebookEdit|ExitPlanMode'])
  })
  // 12/27 피드백: 계정 폴더의 plans/는 읽기 거절 규칙에 막혀 계획을 쓰지 못했고, 계획 카드가 비었다
  it('격리에 든 앱 고치기 대화만 계획 파일을 작업 폴더의 git이 무시하는 자리에 둔다', async () => {
    expect((await run({ appChat: 'c' })).o.settings).toEqual({ plansDirectory: PLANS_DIR })
    seen.wall = wall
    expect((await run({ appChat: 'c' })).o.settings).toEqual({ permissions: { blockReadsOutsideWorkingDirectories: true }, plansDirectory: PLANS_DIR })
    expect((await run()).o.settings).not.toHaveProperty('plansDirectory')
    expect(fs.readFileSync(new URL('../../../.gitignore', import.meta.url), 'utf8').split('\n')).toContain(`/${PLANS_DIR}/`)
  })
})
