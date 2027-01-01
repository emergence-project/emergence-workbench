import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { chromiumLaunch, isBoxed, serverArgs } from './boxed.mjs'

// 폰을 지문과 앱 비밀번호로 여는 것 (명세 187 C6): 비밀번호로 열기 → 지문 등록 → 열쇠 지우기 → 지문으로 열기 → 연결 끊기.
// 지문은 크롬의 가상 인증기(WebAuthn.addVirtualAuthenticator)가 낸다. 서버는 스스로 켠다 (apps/server/src/phoneUnlock.fixture.ts): 예제 서버는 열쇠를 쓰지 않는다
const out = path.resolve(process.argv[3] ?? 'shots/phone-unlock')
fs.mkdirSync(out, { recursive: true })
if (isBoxed()) { console.log('SKIP phone-unlock: a sandboxed browser cannot use the test certificate'); process.exit(0) }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const HOST = 'example-mac.tail0000.ts.net', URL_ = `https://${HOST}/`, PASSWORD = 'only-for-tests-140'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-phone-unlock-'))
const cert = path.join(dir, 'cert.pem'), key = path.join(dir, 'key.pem')
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', `/CN=${HOST}`, '-addext', `subjectAltName=DNS:${HOST}`, '-keyout', key, '-out', cert], { stdio: 'ignore' })
const spki = createHash('sha256').update(new X509Certificate(fs.readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')

const server = spawn(process.execPath, [...serverArgs(root).slice(0, -1), 'apps/server/src/phoneUnlock.fixture.ts', path.join(dir, 'config'), path.join(root, 'apps/web/dist'), cert, key], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] })
let browser, failed = false
try {
  const ports = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The server did not start in 30 seconds')), 30_000)
    readline.createInterface({ input: server.stdout }).on('line', (l) => { if (l.startsWith('{"port"')) { clearTimeout(timer); resolve(JSON.parse(l)) } })
    server.once('exit', () => reject(new Error('The server stopped')))
  })
  browser = await chromium.launch(chromiumLaunch(['--no-proxy-server', `--host-resolver-rules=MAP ${HOST} 127.0.0.1:${ports.front}`, `--ignore-certificate-errors-spki-list=${spki}`]))
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR', userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36' })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) })
  const lock = page.locator('[data-ui="폰 잠김 화면"]'), home = page.locator('[data-ui="폰 탭 바"]')
  const step = async (name, run) => { try { await run(); console.log(`PASS ${name}`) } catch (e) { failed = true; await shot(`FAIL-${name}`).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`); throw e } }

  await step('password', async () => {
    await page.goto(URL_)
    await lock.waitFor()
    assert.equal(await page.getByRole('button', { name: '지문으로 열기' }).count(), 0, 'No fingerprint is registered yet')
    await shot('lock-no-finger')
    await page.getByLabel(/앱 비밀번호/).fill('wrong-one')
    await page.getByRole('button', { name: '열기', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: '비밀번호가 틀립니다' }).waitFor()
    await page.getByLabel(/앱 비밀번호/).fill(PASSWORD)
    await page.getByRole('button', { name: '열기', exact: true }).click()
    await home.waitFor()
  })
  await step('register', async () => {
    const sheet = page.locator('[data-ui="지문 등록 시트"]')
    await sheet.waitFor()
    await shot('register')
    await sheet.getByLabel(/앱 비밀번호/).fill(PASSWORD)
    await sheet.getByRole('button', { name: '지문 등록' }).click()
    await sheet.waitFor({ state: 'detached' })
    assert.equal((await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length, 1)
    await page.reload()
    await home.waitFor()
    await page.waitForLoadState('networkidle')
    assert.equal(await sheet.count(), 0, 'It asked again after registering')
  })
  await step('fingerprint', async () => {
    await context.clearCookies()
    await page.goto(`${URL_}#/projects`)
    await page.reload()
    await lock.waitFor()
    await shot('lock')
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
    await page.getByRole('button', { name: '지문으로 열기' }).click()
    await page.getByRole('alert').filter({ hasText: '지문을 확인하지 못했습니다' }).waitFor()
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
    await page.getByRole('button', { name: '지문으로 열기' }).click()
    await home.waitFor()
    assert.equal(new URL(page.url()).hash, '#/projects', 'The screen was lost')
  })
  await step('disconnect', async () => {
    await page.goto(`${URL_}#/settings/phone`)
    await page.locator('[data-ui="연결된 폰"]').waitFor()
    await page.locator('[data-ui="연결된 폰"]').scrollIntoViewIfNeeded()
    await shot('settings')
    const mine = page.locator('[data-ui="연결된 폰 줄"]').filter({ hasText: '이 기기' })
    await mine.getByRole('button', { name: '연결 끊기' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '연결 끊기' }).click()
    await lock.waitFor() // 새로 고치지 않아도 바로 잠긴다
  })
  await step('wait', async () => {
    await page.getByRole('button', { name: '앱 비밀번호로 열기' }).click()
    await shot('lock-password')
    for (let i = 0; i < 5; i++) {
      await page.getByLabel(/앱 비밀번호/).fill(`wrong-${i}`)
      const answered = page.waitForResponse(/__unlock\/password/)
      await page.getByRole('button', { name: '열기', exact: true }).click()
      await answered
    }
    await page.getByRole('alert').filter({ hasText: '여러 번 틀렸습니다' }).waitFor()
    assert(await page.getByLabel(/앱 비밀번호/).isDisabled())
    await shot('lock-wait')
    await page.getByRole('button', { name: '지문으로 열기' }).click()
    await home.waitFor()
  })
} catch (e) { failed = true; console.error(e.message) } finally {
  await browser?.close()
  if (server.exitCode === null) await new Promise((r) => { server.once('exit', r); server.kill(); setTimeout(r, 5000).unref() })
  fs.rmSync(dir, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
