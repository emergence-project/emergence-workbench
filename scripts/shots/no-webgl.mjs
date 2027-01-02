import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// WebGL을 쓸 수 없는 브라우저 (피드백 1/2 01:21): 지식 지도의 라이브러리는 읽히는 순간 WebGL을 찾는다.
// 그것이 첫 화면에 딸려 오면 앱 전체가 빈 화면이 된다. 빌드한 앱에서만 드러나므로(묶음 나누기) 여기서 본다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/no-webgl.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/no-webgl.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/no-webgl')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
await api.dispose()
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => {
    try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ }
    // 브라우저에 소프트웨어 WebGL이 있어도 없는 것처럼 답한다
    const real = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: new Proxy(real, { apply: (get, canvas, args) => (/webgl/.test(args[0]) ? null : Reflect.apply(get, canvas, args)) }) })
  })
  try { await run(page); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

await caseOf('no-webgl-home-opens', async (page) => {
  await page.goto(new URL('#/', base).href)
  await page.locator('[data-ui="홈"]').first().waitFor()
})

await caseOf('no-webgl-map-says-why', async (page) => {
  await page.goto(new URL('#/library/map', base).href)
  await page.locator('[data-ui="지식 지도 그림"]', { hasText: '하드웨어 가속(WebGL)이 꺼져 있는지' }).waitFor()
  assert.equal(await page.locator('[data-ui="지식 지도 머리줄"]').isVisible(), true, 'The rest of the map screen must stay')
  await page.screenshot({ path: `${out}/map.png` })
})

await browser.close()
if (failed) process.exitCode = 1
