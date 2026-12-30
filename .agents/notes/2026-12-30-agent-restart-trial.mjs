// 명세 162 시험 도구 (2026-12-30): 실제 CLI를 백그라운드 실행기에 붙이고, 앱이 꺼졌다 켜지는 동안 하던 명령 · 끼어들기 · 멈춤 · 허락 물음이 이어지는지 본다.
// 모델은 이 파일의 가짜 서버라 계정과 요금이 들지 않는다. 임시 폴더만 쓴다.
// 준비: 빈 폴더(기본 /tmp/clis, 바꾸려면 CLIS)에 npm i @openai/codex @agentclientprotocol/codex-acp @google/gemini-cli @xai-official/grok
// 실행: node .agents/notes/2026-12-30-agent-restart-trial.mjs <codex|gemini|grok> <장면>
//   steer · stop · card   앱이 켜진 채 끼어들기 · 멈춤, 허락 물음이 열린 채 다시 붙기
//   re · resteer · restop  다시 붙기만, 다시 붙은 뒤 끼어들기 · 멈춤
//   LATE=1                도구가 끝난 직후에 끼어들기 · METHOD=_x.ai/interject  Grok의 끼어들기
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
const who = process.argv[2],
  scene = process.argv[3],
  B = path.join(process.env.CLIS ?? '/tmp/clis', 'node_modules/.bin/'),
  LATE = !!process.env.LATE,
  KEEP = fileURLToPath(new URL('../../apps/server/keeper/keeper.mjs', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = [],
  T0 = Date.now(),
  say = (...a) => console.log(`${((Date.now() - T0) / 1000).toFixed(1)}s`, ...a)
const { srv, url } = await model(log)
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lb-'))),
  home = path.join(tmp, 'h'),
  cwd = path.join(tmp, 'w')
for (const d of [home, cwd]) fs.mkdirSync(d)
let cmd,
  args = [],
  env = { PATH: process.env.PATH, HOME: home, TERM: 'dumb' }
if (who === 'codex') {
  cmd = B + 'codex-acp'
  env.CODEX_HOME = path.join(home, '.codex')
  fs.mkdirSync(env.CODEX_HOME)
  env.CODEX_PATH = B + 'codex'
  env.FAKE = 'x'
  fs.writeFileSync(
    env.CODEX_HOME + '/config.toml',
    `model="fake"\nmodel_provider="fake"\napproval_policy="on-request"\nsandbox_mode="danger-full-access"\n[model_providers.fake]\nname="fake"\nbase_url="${url}/v1"\nwire_api="responses"\nenv_key="FAKE"\n`,
  )
}
if (who === 'gemini') {
  cmd = B + 'gemini'
  args = ['--acp', '-m', 'gemini-2.5-flash']
  env.GEMINI_API_KEY = 'x'
  env.GOOGLE_GEMINI_BASE_URL = url
  env.GEMINI_CLI_TRUST_WORKSPACE = 'true'
  fs.mkdirSync(home + '/.gemini')
  fs.writeFileSync(home + '/.gemini/settings.json', JSON.stringify({ security: { auth: { selectedType: 'gemini-api-key' } }, telemetry: { enabled: false } }))
}
if (who === 'grok') {
  cmd = B + 'grok'
  args = ['agent', '--no-leader', 'stdio']
  env.GROK_HOME = path.join(home, '.grok')
  fs.mkdirSync(env.GROK_HOME)
  env.XAI_API_KEY = 'x'
  env.GROK_XAI_API_BASE_URL = url + '/v1'
  env.GROK_CLI_CHAT_PROXY_BASE_URL = url + '/v1'
  env.GROK_MODELS_BASE_URL = url + '/v1'
  env.GROK_DISABLE_AUTOUPDATER = '1'
  env.GROK_FOLDER_TRUST = '1'
  fs.writeFileSync(
    env.GROK_HOME + '/config.toml',
    `[models]\ndefault="fake"\n[model.fake]\nmodel="fake"\nname="fake"\nbase_url="${url}/v1"\napi_key="x"\napi_backend="chat_completions"\ncontext_window=200000\n`,
  )
}
const dir = path.join(tmp, 'k')
fs.mkdirSync(dir)
const k = spawn(process.execPath, [KEEP], { cwd: '/', detached: true, stdio: ['pipe', 'ignore', 'inherit'] })
k.stdin.end(JSON.stringify({ command: cmd, args, cwd, env, dir, sock: dir + '/s', key: 'K', awayMs: 60000, leaveMs: 1000, checkMs: 1000 }))
while (!fs.existsSync(dir + '/keeper.json')) await sleep(20)
let hold = false
function attach(from, name) {
  return new Promise((ok) => {
    const s = net.connect(dir + '/s')
    let rest = ''
    const c = { seq: 1000 * (name === 'A' ? 1 : 2), w: new Map(), last: from, asks: [], text: '', tools: [] }
    s.on('error', () => {})
    s.write(JSON.stringify({ key: 'K', from }) + '\n')
    s.setEncoding('utf8').on('data', (d) => {
      const p = (rest + d).split('\n')
      rest = p.pop()
      for (const l of p) {
        const m = JSON.parse(l)
        if (m.hello) {
          c.hello = m.hello
          ok(c)
        } else if (m.exit) say(name, '에이전트 끝남', JSON.stringify(m.exit))
        else if (m.err && process.env.ERR) say('ERR', m.err.slice(0, 600))
        else if (m.l) {
          c.last = m.n
          c.on(m.l)
        }
      }
    })
    c.raw = (o) => s.write(JSON.stringify({ in: JSON.stringify({ jsonrpc: '2.0', ...o }) }) + '\n')
    c.req = (method, params) => {
      const id = c.seq++
      c.raw({ id, method, params })
      return Object.assign(new Promise((o, f) => c.w.set(id, { o, f })), { id })
    }
    c.allow = (m) => {
      const o = m.params.options.find((x) => x.kind === 'allow_once') ?? m.params.options[0]
      c.raw({ id: m.id, result: { outcome: { outcome: 'selected', optionId: o.optionId } } })
    }
    c.on = (l) => {
      let m
      try {
        m = JSON.parse(l)
      } catch {
        return
      }
      if (process.env.RAW) say('<', l.slice(0, 400))
      if (m.method === 'session/request_permission') {
        say(name, '허락 물음', m.id)
        c.asks.push(m)
        if (!hold) c.allow(m)
        return
      }
      if (m.method && m.id !== undefined) {
        c.raw({ id: m.id, error: { code: -32601, message: 'no' } })
        return
      }
      if (m.method === 'session/update') {
        const u = m.params.update
        if (u.sessionUpdate === 'agent_message_chunk') {
          c.text += u.content.text
          say(name, '글', u.content.text.slice(0, 200))
        } else if (/tool_call/.test(u.sessionUpdate)) {
          if (u.status === 'completed') c.ended = true
          say(name, u.sessionUpdate, u.status ?? '', (u.title ?? '').slice(0, 60))
        }
        return
      }
      if (m.id !== undefined) {
        const w = c.w.get(m.id)
        if (w) {
          c.w.delete(m.id)
          m.error ? w.f(new Error(JSON.stringify(m.error).slice(0, 300))) : w.o(m.result)
        } else say(name, '모르는 답', m.id)
      }
    }
    c.drop = () => s.destroy()
  })
}
const until = async (f, ms = 30000) => {
  const e = Date.now() + ms
  while (!f()) {
    if (Date.now() > e) throw new Error('시간 넘음')
    await sleep(30)
  }
}
const T = (t) => [{ type: 'text', text: t }],
  show = async (p, n) =>
    p.then(
      (r) => say(n, '→', JSON.stringify(r).slice(0, 160)),
      (e) => say(n, '✗', e.message),
    )
const ps = async () =>
  fs.existsSync(cwd + '/ran.txt')
    ? fs
        .readFileSync(cwd + '/ran.txt', 'utf8')
        .trim()
        .split('\n').length
    : 0
try {
  let a = await attach(0, 'A')
  const init = await a.req('initialize', {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    clientInfo: { name: 'lab', version: '1' },
  })
  if (scene === 'caps') {
    console.log(JSON.stringify(init, null, 1).slice(0, 6000))
  } else {
    if (who === 'grok') await a.req('authenticate', { methodId: 'xai.api_key' }).catch((e) => say('auth', e.message))
    const ses = await a.req('session/new', { cwd, mcpServers: [] }),
      sessionId = ses.sessionId
    say('세션', sessionId)
    if (who === 'codex') await a.req('session/set_mode', { sessionId, modeId: scene === 'card' ? 'read-only' : 'agent' }).catch((e) => say('mode', e.message))
    const steer = (c) =>
      who === 'codex'
        ? c.req('_session/steering', { sessionId, prompt: T('STEER') })
        : process.env.METHOD
          ? c.req(process.env.METHOD, { sessionId, text: 'STEER', prompt: T('STEER'), content: T('STEER') })
          : c.req('session/prompt', { sessionId, prompt: T('STEER'), ...(process.env.META && { _meta: JSON.parse(process.env.META) }) })
    hold = scene === 'card'
    const p = a.req('session/prompt', { sessionId, prompt: T('SLOW') })
    show(p, '첫 차례')
    if (scene === 'card') {
      await until(() => a.asks.length)
      a.drop()
      say('앱 꺼짐')
      await sleep(1500)
      say('꺼진 동안 돈 수', await ps())
      hold = false
      const b = await attach(a.last, 'B')
      say('남은 물음', b.hello.open.length)
      const w = new Promise((o, f) => b.w.set(p.id, { o, f }))
      for (const x of b.hello.open) b.on(x.l)
      await show(w, '이어받은 차례')
      say('돈 수', await ps())
    } else {
      await until(() => fs.existsSync(cwd + '/start.txt'), 25000)
      await sleep(1000)
      let c = a
      if (/^re/.test(scene)) {
        a.drop()
        say('앱 꺼짐')
        await sleep(700)
        c = await attach(a.last, 'B')
        say('앱 다시 붙음')
        const w = new Promise((o, f) => c.w.set(p.id, { o, f }))
        show(w, '이어받은 차례')
        c.wait = w.catch(() => {})
        for (const x of c.hello.open) c.on(x.l)
      } else c.wait = p.catch(() => {})
      if (/steer/.test(scene)) {
        if (LATE) await until(() => c.ended)
        say('끼어들기 보냄')
        const s = steer(c)
        show(s, '끼어들기')
        await Promise.race([Promise.all([c.wait, s.catch(() => {})]), sleep(15000)])
        await sleep(1500)
        say('명령이 끝까지 돈 수', await ps())
        const seen = log.filter((x) => JSON.stringify(x.j).includes('STEER')).map((x) => ((x.at - T0) / 1000).toFixed(1) + 's')
        say('모델이 끼어든 말을 본 때', seen.join(' '))
      } else if (/stop/.test(scene)) {
        say('멈춤 보냄')
        c.raw({ method: 'session/cancel', params: { sessionId } })
        await Promise.race([c.wait, sleep(8000)])
        await sleep(4500)
        say('명령이 끝까지 돈 수(0이면 멈춤)', await ps())
        await show(c.req('session/prompt', { sessionId, prompt: T('AFTER') }), '다음 지시')
      } else {
        await Promise.race([c.wait, sleep(15000)])
        say('돈 수', await ps())
      }
    }
  }
  say('모델 물음 수', log.length, [...new Set(log.map((x) => x.url))].join(' '))
} catch (e) {
  say('실패', e.message)
  console.log(
    log
      .slice(-2)
      .map((x) => x.url + ' ' + JSON.stringify(x.j).slice(0, 500))
      .join('\n'),
  )
} finally {
  const at = JSON.parse(fs.readFileSync(dir + '/keeper.json'))
  try {
    process.kill(at.keeper, 'SIGTERM')
  } catch {}
  await sleep(400)
  srv.close()
  if (!process.env.KEEP) fs.rmSync(tmp, { recursive: true, force: true })
  process.exit(0)
}

// 가짜 모델: 말에 SLOW가 있고 그 뒤의 도구 결과가 없으면 셸 명령, 아니면 본 사용자 말을 그대로 답한다
function model(log) {
  let n = 0
  const srv = http.createServer((q, r) => {
    let b = ''
    q.on('data', (d) => (b += d)).on('end', () => {
      let j = {}
      try {
        j = JSON.parse(b)
      } catch {}
      log.push({ url: q.url, at: Date.now(), j })
      const all = JSON.stringify(j.input ?? j.messages ?? j.contents ?? '')
      const sse = async (rows) => {
        if (LATE && done && !/STEER/.test(all)) await new Promise((k) => setTimeout(k, 3000))
        r.writeHead(200, { 'content-type': 'text/event-stream' })
        for (const [e, d] of rows) r.write((e ? `event: ${e}\n` : '') + `data: ${typeof d === 'string' ? d : JSON.stringify(d)}\n\n`)
        r.end()
      }
      const tools = (j.tools ?? []).flatMap((t) => t.functionDeclarations ?? [t.function ?? t])
      const sh = tools.find((t) => /^(shell|exec_command|run_shell_command|run_terminal_c|bash|shell_command|local_shell)/i.test(t.name ?? ''))
      const done = /function_call_output|"role":"tool"|functionResponse|custom_tool_call_output/.test(all)
      const marks = [...new Set(all.match(/SLOW\d?|STEER\d?|AFTER\d?|INTERRUPT\w*/g) ?? [])].join(',')
      const cmd = process.env.CMD ?? 'echo s > start.txt; sleep 4; echo x >> ran.txt; echo slow-done'
      const args = () => {
        const p = Object.keys(sh.parameters?.properties ?? sh.parametersJsonSchema?.properties ?? {})
        const a = {}
        if (p.includes('cmd')) a.cmd = cmd
        else a.command = sh.name === 'shell' ? ['bash', '-lc', cmd] : cmd
        if (p.includes('description')) a.description = 'x'
        if (p.includes('yield_time_ms')) a.yield_time_ms = 20000
        if (p.includes('timeout')) a.timeout = 60000
        return a
      }
      const call = sh && /SLOW/.test(all) && !done,
        id = 'c' + ++n,
        text = `SAW[${marks}]${/slow-done\\n|output[^}]*slow-done|slow-done/.test(all.replace(/echo slow-done/g, '')) ? ' RESULT' : ' NORESULT'}`
      if (/responses/.test(q.url)) {
        const item = call
          ? { type: 'function_call', id: 'fc' + n, call_id: id, name: sh.name, arguments: JSON.stringify(args()), status: 'completed' }
          : { type: 'message', id: 'm' + n, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] }
        const resp = {
          id: 'r' + n,
          object: 'response',
          status: 'completed',
          model: j.model,
          output: [item],
          usage: {
            input_tokens: 10,
            output_tokens: 5,
            total_tokens: 15,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens_details: { reasoning_tokens: 0 },
          },
        }
        const rows = [
          ['response.created', { type: 'response.created', sequence_number: 0, response: { ...resp, status: 'in_progress', output: [] } }],
          [
            'response.output_item.added',
            { type: 'response.output_item.added', output_index: 0, sequence_number: 1, item: call ? { ...item, arguments: '' } : { ...item, content: [] } },
          ],
        ]
        if (!call)
          rows.push(
            [
              'response.content_part.added',
              {
                type: 'response.content_part.added',
                item_id: item.id,
                output_index: 0,
                content_index: 0,
                sequence_number: 2,
                part: { type: 'output_text', text: '', annotations: [] },
              },
            ],
            [
              'response.output_text.delta',
              { type: 'response.output_text.delta', item_id: item.id, output_index: 0, content_index: 0, sequence_number: 3, delta: text },
            ],
          )
        rows.push(
          ['response.output_item.done', { type: 'response.output_item.done', output_index: 0, sequence_number: 5, item }],
          ['response.completed', { type: 'response.completed', sequence_number: 6, response: resp }],
        )
        return sse(rows)
      }
      if (/chat\/completions/.test(q.url)) {
        const base = { id: 'x' + n, object: 'chat.completion.chunk', created: 1, model: j.model }
        const delta = call
          ? {
              role: 'assistant',
              content: null,
              tool_calls: [{ index: 0, id, type: 'function', function: { name: sh.name, arguments: JSON.stringify(args()) } }],
            }
          : { role: 'assistant', content: text }
        if (!j.stream) {
          r.setHeader('content-type', 'application/json')
          return r.end(
            JSON.stringify({
              ...base,
              object: 'chat.completion',
              choices: [{ index: 0, message: delta, finish_reason: call ? 'tool_calls' : 'stop' }],
              usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
            }),
          )
        }
        return sse([
          ['', { ...base, choices: [{ index: 0, delta, finish_reason: null }] }],
          [
            '',
            {
              ...base,
              choices: [{ index: 0, delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }],
              usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
            },
          ],
          ['', '[DONE]'],
        ])
      }
      if (/generateContent|GenerateContent/.test(q.url)) {
        const c = {
          candidates: [
            { index: 0, finishReason: 'STOP', content: { role: 'model', parts: [call ? { functionCall: { id, name: sh.name, args: args() } } : { text }] } },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
          modelVersion: 'gemini-2.5-pro',
        }
        if (/stream/.test(q.url)) return sse([['', c]])
        r.setHeader('content-type', 'application/json')
        return r.end(JSON.stringify(c))
      }
      r.setHeader('content-type', 'application/json')
      r.end(JSON.stringify({ object: 'list', data: [{ id: 'fake', object: 'model' }], models: [], totalTokens: 10 }))
    })
  })
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}` })))
}
