// 폰을 지문으로 여는 것을 브라우저로 보는 시험(scripts/shots/phone-unlock.mjs)의 서버 (명세 187): 열쇠를 요구하는 앱과, 그 앞의 Tailscale 자리(https · 계정 머리).
// 쓰는 법: node --import tsx apps/server/src/phoneUnlock.fixture.ts <설정 폴더> <화면 폴더> <인증서> <인증서의 열쇠>. 켜지면 한 줄에 두 포트를 적는다
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { buildApp } from './app.js'
import { ensureServerKey } from './appKey.js'
import { samplePhone } from './phone.js'
import { serveStatic } from './static.js'
import { fastPassword, TEST_PASSWORD } from './testPassword.js'

const [configDir = '', dist = '', cert = '', certKey = ''] = process.argv.slice(2)
const portOf = (s: { address(): string | net.AddressInfo | null }): number => { const a = s.address(); return a && typeof a === 'object' ? a.port : 0 }
const empty = net.createServer()
const port = await new Promise<number>((ok) => empty.listen(0, '127.0.0.1', () => { const p = portOf(empty); empty.close(() => ok(p)) }))
const key = ensureServerKey(configDir), password = fastPassword(configDir)
if (password.view().state === 'none') await password.set(TEST_PASSWORD)
const app = buildApp({ configDir, key, port, keyMode: { required: true, keep: true }, sandbox: true, phone: samplePhone(), appPassword: password })
serveStatic(app, dist)
await app.listen({ port, host: '127.0.0.1' })
await app.inject({ method: 'POST', url: '/api/phone/on', headers: { 'x-rw-key': key } })

const to = (req: http.IncomingMessage) => ({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: { ...req.headers, 'tailscale-user-login': 'me@example.com' } })
const front = https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(certKey) }, (req, res) => {
  req.pipe(http.request(to(req), (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res) }).on('error', () => res.destroy()))
})
front.on('upgrade', (req, socket) => {
  const up = http.request(to(req))
  up.on('upgrade', (r, far) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${String(v)}`).join('\r\n')}\r\n\r\n`)
    for (const [a, b] of [[socket, far], [far, socket]] as const) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); a.pipe(b) }
  })
  up.on('response', () => socket.destroy()).on('error', () => socket.destroy()).end()
})
await new Promise<void>((ok) => { front.listen(0, '127.0.0.1', () => ok()) })
console.log(JSON.stringify({ port, front: portOf(front) }))
