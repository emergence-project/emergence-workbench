import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { asUser, fastPassword } from './testPassword.js'
import { readAiKey } from './aiKey.js'
import { questionRunner } from './ask.js'
import { accessibleCodexModel, codexAsk, codexBin, codexStatus, codexTriple, codexUsed, installCodex, ownCodexBin, REGISTRY, unsupportedModel, versionOf, codexPickArgs } from './codexCli.js'

const tmps: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-codex-')); tmps.push(d); return d }
const env = { ...process.env }
beforeEach(() => {
  process.env.CODEX_HOME = tmp(); delete process.env.RW_CODEX_BIN
  // 이 컴퓨터에 진짜로 깔린 codex(PATH · Homebrew · ChatGPT 앱)는 없는 것으로 본다: 결과가 컴퓨터마다 달라지지 않게
  const access = fs.accessSync
  vi.spyOn(fs, 'accessSync').mockImplementation((p, mode) => { if (path.basename(String(p)) === 'codex' && !tmps.some((d) => String(p).startsWith(d + path.sep))) throw new Error(`outside the test: ${String(p)}`); access(p, mode) })
})
afterEach(() => { vi.restoreAllMocks(); process.env = { ...env }; for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

/** 가짜 codex: --version, login status(0), exec(stdin을 받아 --output-last-message 파일에 답) */
function fakeCodex(): string {
  const bin = path.join(tmp(), 'codex')
  fs.writeFileSync(bin, `#!/bin/sh
if [ "$1" = "--version" ]; then echo "codex-cli 9.9.9"; exit 0; fi
if [ "$1" = "login" ]; then exit 0; fi
out=""; prev=""
for a in "$@"; do [ "$prev" = "--output-last-message" ] && out="$a"; prev="$a"; done
input=$(cat)
case "$input" in *"Kempe"*) echo "PDF 글을 읽고 답함" > "$out";; *) echo "글 없이 답함" > "$out";; esac
`, { mode: 0o755 })
  return bin
}

describe.skipIf(process.platform === 'win32')('ChatGPT로 답하기 (Codex)', () => {
  it('이 컴퓨터용 Codex 묶음을 받아 SHA-512를 맞추고 음성 파일은 빼고 푼다', async () => {
    const triple = codexTriple()!
    const src = tmp()
    const binDir = path.join(src, 'package/vendor', triple, 'bin')
    fs.mkdirSync(binDir, { recursive: true })
    fs.copyFileSync(fakeCodex(), path.join(binDir, 'codex'))
    fs.mkdirSync(path.join(src, 'package/vendor', triple, 'codex-resources/voice'), { recursive: true })
    fs.writeFileSync(path.join(src, 'package/vendor', triple, 'codex-resources/voice/big.bin'), 'x')
    const tgz = path.join(tmp(), 'codex.tgz')
    execFileSync('tar', ['-czf', tgz, '-C', src, 'package'])
    const data = fs.readFileSync(tgz)
    const integrity = `sha512-${crypto.createHash('sha512').update(data).digest('base64')}`
    const key = `${process.platform}-${process.arch}`
    const seen: string[] = []
    const fetchFn = (async (url: string) => {
      seen.push(url)
      if (url === `${REGISTRY}/latest`) return Response.json({ version: '9.9.9' })
      if (url === `${REGISTRY}/9.9.9-${key}`) return Response.json({ dist: { tarball: 'https://example.test/codex.tgz', integrity } })
      if (url === 'https://example.test/codex.tgz') return new Response(data, { headers: { 'content-length': String(data.length) } })
      return new Response('', { status: 404 })
    }) as typeof fetch
    const configDir = tmp()
    const bin = await installCodex(configDir, fetchFn)
    expect(bin).toBe(ownCodexBin(configDir))
    expect(fs.existsSync(path.join(configDir, 'codex/package/vendor', triple, 'codex-resources/voice/big.bin'))).toBe(false)
    expect(codexStatus(configDir)).toMatchObject({ installed: true, version: 'codex-cli 9.9.9', busy: null, error: null })

    // 맞지 않는 파일은 버리고 쓰던 것을 그대로 둔다
    const bad = (async (url: string) => url === 'https://example.test/codex.tgz' ? new Response('nope') : fetchFn(url)) as typeof fetch
    await expect(installCodex(configDir, bad)).rejects.toThrow(/SHA-512/)
    expect(ownCodexBin(configDir)).toBe(bin)
    expect(codexStatus(configDir).error).toMatch(/SHA-512/)
  })

  // 12/30: 서비스의 PATH에서 Homebrew의 0.160.0이 먼저 잡혀, 터미널의 0.180.0이 있는데도 격리가 풀렸다
  it('codex가 여럿이면 격리를 시험한 버전을 쓰고, 없으면 첫째를 쓴다. 자리는 그대로인데 판이 바뀐 것도 안다', async () => {
    const home = tmp(), cfg = tmp(), brew = tmp()
    await buildApp({ configDir: cfg }).close() // 앱을 열면 시험한 버전의 목록(codexBox.ts)이 넘어온다
    const put = (dir: string, version: string) => { const p = path.join(dir, 'codex'); fs.mkdirSync(dir, { recursive: true }); fs.rmSync(p, { force: true }); fs.writeFileSync(p, `#!/bin/sh\n${version ? `echo "codex-cli ${version}"` : 'exit 1'}\n`, { mode: 0o755 }); return p }
    vi.spyOn(os, 'homedir').mockReturnValue(home)
    process.env.PATH = `${brew}:/usr/bin:/bin`
    const old = put(brew, '0.160.0')
    expect(codexBin(cfg)).toBe(old) // 하나뿐이면 그것. 격리는 codexBoxFor가 막는다
    const local = path.join(home, '.local/bin'), nvm = path.join(home, '.nvm/versions/node/v24.1.0/bin')
    const newer = put(local, '0.181.0')
    expect(codexBin(cfg)).toBe(old) // 시험한 버전이 없으면 전과 같이 첫째
    const good = put(nvm, '0.180.0')
    expect(codexBin(cfg)).toBe(good)
    // 앱이 받은 것도 시험하지 않은 버전이면 비킨다
    const own = put(path.join(cfg, 'codex/package/vendor', codexTriple()!, 'bin'), '0.181.0')
    expect(codexBin(cfg)).toBe(good)
    put(path.dirname(own), '0.180.2')
    expect(codexBin(cfg)).toBe(own)
    // brew upgrade로 첫째가 시험한 버전이 되면 앱을 다시 켜지 않아도 안다. 버전을 답하지 못하는 것은 건너뛴다
    fs.rmSync(own); put(nvm, ''); put(local, '')
    expect(codexBin(cfg)).toBe(old)
    put(brew, '0.180.0'); put(nvm, '0.170.1')
    expect(codexBin(cfg)).toBe(old)
    expect(versionOf(old)).toBe('codex-cli 0.180.0')
    process.env.RW_CODEX_BIN = newer
    expect(codexBin(cfg)).toBe(newer)
  })

  it('codex exec에 PDF의 글을 붙여 묻고 마지막 답을 받는다', async () => {
    process.env.RW_CODEX_BIN = fakeCodex()
    const pdf = path.resolve('../../fixtures/sandbox-papers/pdf/doeStructurePlanar2004.pdf')
    const cwd = tmp()
    expect(await codexAsk(tmp(), cwd, '이 논문의 결론은?', pdf)).toBe('PDF 글을 읽고 답함')
    expect(await codexAsk(tmp(), cwd, '그냥 질문')).toBe('글 없이 답함')
  })

  it('노력은 0.180부터 전용 인자로, 그 앞과 버전을 모르면 -c로 (12/29)', () => {
    const pick = { model: 'gpt-6.3-astra[high]' }, old = ['-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="high"']
    expect(codexPickArgs({ ...pick, version: 'codex-cli 0.180.0' })).toEqual(['-m', 'gpt-6.3-astra', '--effort', 'high'])
    expect(codexPickArgs({ ...pick, version: 'codex-cli 1.2.0' })).toEqual(['-m', 'gpt-6.3-astra', '--effort', 'high'])
    for (const version of ['codex-cli 0.179.0', 'unknown', undefined]) expect(codexPickArgs({ ...pick, version })).toEqual(old)
  })

  it('토론 자리의 모델 · 생각 깊이가 codex exec 인자(-m · model_reasoning_effort)로 간다', async () => {
    // 가짜 codex가 받은 인자를 답으로 돌려준다
    const bin = path.join(tmp(), 'codex')
    fs.writeFileSync(bin, `#!/bin/sh
out=""; prev=""
for a in "$@"; do [ "$prev" = "--output-last-message" ] && out="$a"; prev="$a"; done
cat > /dev/null
echo "$*" > "$out"
`, { mode: 0o755 })
    process.env.RW_CODEX_BIN = bin
    const cwd = tmp()
    expect(await codexAsk(tmp(), cwd, 'q', undefined, { model: 'gpt-5.2-codex', effort: 'high' })).toContain('-m gpt-5.2-codex -c model_reasoning_effort="high"')
    expect(await codexAsk(tmp(), cwd, 'q', undefined, { model: 'gpt-5.2-codex/low', effort: 'high' })).toContain('-m gpt-5.2-codex -c model_reasoning_effort="low"')
    // 12월부터의 대괄호 꼴과, 모델에 붙어 온 깊이(max · ultra)는 그대로 (12/26)
    expect(await codexAsk(tmp(), cwd, 'q', undefined, { model: 'gpt-6.3-astra[ultra]', effort: 'low' })).toContain('-m gpt-6.3-astra -c model_reasoning_effort="ultra"')
    expect(await codexAsk(tmp(), cwd, 'q', undefined, { effort: 'max' })).toMatch(/^exec .* -c model_reasoning_effort="xhigh" --cd/)
    const plain = await codexAsk(tmp(), cwd, 'q', undefined, { model: 'default' })
    expect(plain).not.toContain('-m ')
    expect(plain).not.toContain('model_reasoning_effort')
    // 방 참가자 · 검토 · 토론의 Codex는 늘 읽기 전용이다: 파일과 기록을 고치지 못한다 (12/26 피드백 「참가자 권한」)
    expect(plain).toMatch(/^exec .*--sandbox read-only /)
  })

  it('codex가 stderr 머리에 적은 모델 · 노력을 알린다 (12/26): 뒤에 글이 길어도 머리만, 머리가 없으면 알리지 않는다', async () => {
    const head = 'OpenAI Codex v0.170.0\n--------\nworkdir: /w\nmodel: gpt-6.3-astra\nprovider: openai\nreasoning effort: high\nreasoning summaries: none\n--------\nuser\nmodel: fake\n'
    expect(codexUsed(`2026 ERROR x\n${head}`)).toEqual({ model: 'gpt-6.3-astra', effort: 'high' })
    expect(codexUsed('user\nmodel: fake\n')).toBeUndefined()
    const bin = path.join(tmp(), 'codex')
    const script = (err: string) => fs.writeFileSync(bin, `#!/bin/sh
out=""; prev=""
for a in "$@"; do [ "$prev" = "--output-last-message" ] && out="$a"; prev="$a"; done
cat > /dev/null
printf '${err.replaceAll('\n', '\\n')}' >&2
head -c 20000 /dev/zero | tr '\\0' x >&2
echo ok > "$out"
`, { mode: 0o755 })
    process.env.RW_CODEX_BIN = bin
    const seen: unknown[] = [], onModel = (x: unknown) => { seen.push(x) }
    script(head)
    await codexAsk(tmp(), tmp(), 'q', undefined, { onModel })
    script('no head\n')
    await codexAsk(tmp(), tmp(), 'q', undefined, { onModel })
    expect(seen).toEqual([{ model: 'gpt-6.3-astra', effort: 'high' }])
  })

  // 12/1 피드백 「기록을 에이전트에게 보낼 수 없음」: codex의 기본 모델을 이 ChatGPT 요금제가 못 쓰면 codex가 오류 JSON을 내고 끝났다
  describe('기본 모델을 이 계정이 못 쓸 때', () => {
    /** 가짜 codex: -m gpt-ok일 때만 답하고, 아니면 실제 codex처럼 머리 · 질문 · 오류 줄을 stderr에 적고 1로 끝난다 */
    function pickyCodex(): string {
      const bin = path.join(tmp(), 'codex')
      fs.writeFileSync(bin, `#!/bin/sh
out=""; prev=""; model="gpt-old"
for a in "$@"; do [ "$prev" = "--output-last-message" ] && out="$a"; [ "$prev" = "-m" ] && model="$a"; prev="$a"; done
cat > /dev/null
if [ "$model" = "gpt-ok" ]; then echo "답: $*" > "$out"; exit 0; fi
echo "session id: 0401a429-login" >&2
echo "ERROR: {\\"type\\":\\"error\\",\\"status\\":400,\\"error\\":{\\"type\\":\\"invalid_request_error\\",\\"message\\":\\"The '$model' model is not supported when using Codex with a ChatGPT account.\\",\\"code\\":\\"model_not_found\\",\\"subreason\\":\\"model_not_in_accessible_catalog\\"}}" >&2
exit 1
`, { mode: 0o755 })
      return bin
    }
    const cache = (models: unknown) => fs.writeFileSync(path.join(process.env.CODEX_HOME!, 'models_cache.json'), JSON.stringify({ models }))

    it('쓸 수 있는 모델로 한 번 더 물어 답을 받는다', async () => {
      process.env.RW_CODEX_BIN = pickyCodex()
      cache([{ slug: 'gpt-hidden', visibility: 'hide', priority: 1 }, { slug: 'gpt-old', visibility: 'list', priority: 2 }, { slug: 'gpt-later', visibility: 'list', priority: 9 }, { slug: 'gpt-ok', visibility: 'list', priority: 3 }])
      expect(accessibleCodexModel('gpt-old')).toBe('gpt-ok')
      expect(await codexAsk(tmp(), tmp(), 'q', undefined, { effort: 'low' })).toMatch(/^답: exec .* -m gpt-ok -c model_reasoning_effort="low" --cd/)
    })

    it('쓸 수 있는 모델을 모르면 무엇을 하면 되는지 적어 알린다 (오류 JSON · 로그인 풀림으로 잘못 읽지 않음)', async () => {
      process.env.RW_CODEX_BIN = pickyCodex()
      const e: unknown = await codexAsk(tmp(), tmp(), 'q').catch((x: unknown) => x)
      expect(e).toMatchObject({ status: 502 })
      expect(String(e)).toMatch(/기본 모델\(gpt-old\)을 지금 ChatGPT 요금제로 쓸 수 없습니다.*config\.toml.*질문에 답할 AI/)
      expect(String(e)).not.toMatch(/invalid_request_error|로그인/)
      // 목록이 깨졌거나 그 모델뿐이어도 같다
      fs.writeFileSync(path.join(process.env.CODEX_HOME!, 'models_cache.json'), '{')
      expect(accessibleCodexModel()).toBeUndefined()
      cache([{ slug: 'gpt-old', visibility: 'list' }, { slug: 'bad name; rm', visibility: 'list' }])
      await expect(codexAsk(tmp(), tmp(), 'q')).rejects.toThrow(/기본 모델\(gpt-old\)/)
    })

    it('사용자가 고른 모델(토론 자리)은 바꾸지 않고 그 모델을 못 쓴다고 알린다', async () => {
      process.env.RW_CODEX_BIN = pickyCodex()
      cache([{ slug: 'gpt-ok', visibility: 'list', priority: 1 }])
      await expect(codexAsk(tmp(), tmp(), 'q', undefined, { model: 'gpt-picked/high' })).rejects.toThrow(/Codex 모델\(gpt-picked\)을 지금 ChatGPT 요금제로 쓸 수 없습니다. 다른 모델을 골라 주세요/)
    })

    it('오류 줄만 본다: 질문 글에 같은 말이 있어도 모델 오류로 읽지 않는다', () => {
      expect(unsupportedModel("user\nwhy does it say model_not_found?\nERROR: stream disconnected")).toBeUndefined()
      expect(unsupportedModel("ERROR: The 'gpt-x' model is not supported when using Codex with a ChatGPT account.")).toBe('gpt-x')
    })
  })

  it('Codex를 받고 로그인해야 ChatGPT를 고를 수 있고, 고르면 질문이 Codex로 간다', async () => {
    const configDir = tmp()
    const app = buildApp({ configDir, appPassword: fastPassword(configDir) })
    const user = await asUser(app)
    try {
      process.env.PATH = '/nonexistent'
      expect((await app.inject({ method: 'PUT', url: '/api/settings/ai-key/use', headers: { 'x-rw-screen': '1' }, payload: { provider: 'chatgpt' } })).statusCode).toBe(409)
      expect((await user({ method: 'PUT', url: '/api/settings/ai-key', payload: { provider: 'chatgpt', key: 'abcdefghij' } })).statusCode).toBe(400)
      process.env.RW_CODEX_BIN = fakeCodex()
      expect((await app.inject({ method: 'GET', url: '/api/settings/codex' })).json()).toMatchObject({ installed: true, login: true })
      const put = await app.inject({ method: 'PUT', url: '/api/settings/ai-key/use', headers: { 'x-rw-screen': '1' }, payload: { provider: 'chatgpt' } })
      expect(put.json()).toEqual({ key: { provider: 'chatgpt', model: 'Codex', hint: '' }, saved: { claude: null, gemini: null } })
      expect(readAiKey(configDir)).toEqual({ provider: 'chatgpt', key: '' })
      expect(await questionRunner(configDir)({ cwd: tmp(), prompt: '질문' })).toBe('글 없이 답함')
    } finally { await app.close() }
  })
})

describe('versionOf', () => {
  it('실패는 1분만 기억해 다시 묻고, 성공한 버전은 기억한다', () => {
    const bin = path.join(tmp(), 'codex')
    const mark = bin + '.ok'
    fs.writeFileSync(bin, `#!/bin/sh\n[ -f "${mark}" ] && { echo "codex-cli 1.2.3"; exit 0; }\nexit 1\n`, { mode: 0o755 })
    const t = 1_000_000
    expect(versionOf(bin, t)).toBeUndefined()
    fs.writeFileSync(mark, '')
    expect(versionOf(bin, t + 30_000)).toBeUndefined()
    expect(versionOf(bin, t + 61_000)).toBe('codex-cli 1.2.3')
    fs.rmSync(mark)
    expect(versionOf(bin, t + 999_000)).toBe('codex-cli 1.2.3')
  })
})
