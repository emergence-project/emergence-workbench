/**
 * 보기 전용 입구 (확장 app-view): 보이지 않는 크롬이 들어오는 유일한 길.
 * - 크롬에는 앱의 열쇠를 주지 않는다. 이 입구가 요청을 앱 안에서 대신 부르며(inject) 열쇠를 붙인다.
 * - GET · HEAD만 지나간다. 나머지는 여기서 405로 끝나, 화면의 어떤 단추를 눌러도 앱에 닿지 않는다.
 * - GET이라도 무언가를 적거나 비밀을 주는 주소(HIDDEN)는 403이다.
 * - 표식(쿠키)이 없으면 401이다: 같은 컴퓨터의 다른 프로그램과 격리 안의 명령이 이 포트를 찾아도 쓰지 못한다.
 */
import crypto from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { FastifyInstance } from 'fastify'
import { KEY_HEADER } from '../../appKey.js'
import { allowedRequest, oddPath } from '../../hostGuard.js'
import { hiddenFromView, viewUrl } from './hidden.js'

export const VIEW_COOKIE = 'rw_view'
/** 앱이 이 요청을 사용자의 누름으로 읽지 않게 붙이는 에이전트 이름 */
export const VIEW_AGENT = 'app-view'
/** 크롬이 보낸 머리 가운데 앱에 전하는 것. 나머지(쿠키 · Origin · 열쇠 · 화면 표시)는 버린다 */
const PASS = ['accept', 'accept-language', 'range', 'if-none-match', 'if-modified-since', 'x-rw-lang']
const DROP = new Set(['set-cookie', 'content-length', 'transfer-encoding', 'connection', 'keep-alive'])

export interface Door { url: string; token: string; close: () => Promise<void> }

const same = (a: string, b: string): boolean => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
const hasToken = (cookie: string | undefined, token: string): boolean => (cookie ?? '').split(';').some((p) => { const [k, v] = p.trim().split('='); return k === VIEW_COOKIE && v !== undefined && same(Buffer.from(v).toString('hex'), Buffer.from(token).toString('hex')) })

/** refused: 막은 요청을 알린다 (방법과 주소, 물음표 뒤는 뺀다) */
export async function openDoor(app: Pick<FastifyInstance, 'inject'>, o: { key?: string | undefined; port?: number | undefined }, refused: (method: string, path: string) => void): Promise<Door> {
  const token = crypto.randomBytes(24).toString('hex')
  const server = http.createServer((req, res) => { void answer(req, res).catch(() => { if (!res.headersSent) res.writeHead(502); res.end() }) })
  async function answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const say = (status: number, error: string) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify({ error })) }
    const url = req.url ?? '/', method = req.method ?? 'GET', h = req.headers, one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
    req.resume() // 거절하는 요청의 몸은 읽고 버린다
    if (!hasToken(h.cookie, token)) return say(401, 'View only')
    if (oddPath(url) || !allowedRequest({ host: h.host, origin: h.origin, site: one(h['sec-fetch-site']), mode: one(h['sec-fetch-mode']) })) return say(403, 'View only')
    const pathOnly = url.split('?')[0]!
    if (method !== 'GET' && method !== 'HEAD') { refused(method, pathOnly); return say(405, '보기 전용입니다 · View only') }
    if (h.upgrade !== undefined || hiddenFromView(url)) { if (h.upgrade === undefined) refused(method, pathOnly); return say(403, '보기 전용 화면에는 보이지 않습니다 · Not shown in the view-only window') }
    const pass = Object.fromEntries(PASS.flatMap((k) => { const v = one(h[k]); return v === undefined ? [] : [[k, v]] }))
    const got = await app.inject({ method, url: viewUrl(url), headers: { ...pass, host: `127.0.0.1:${o.port ?? 0}`, 'x-rw-agent': VIEW_AGENT, ...(o.key && { [KEY_HEADER]: o.key }) } })
    const out: http.OutgoingHttpHeaders = {}
    for (const [k, v] of Object.entries(got.headers)) if (v !== undefined && !DROP.has(k)) out[k] = v
    res.writeHead(got.statusCode, out).end(got.rawPayload)
  }
  await new Promise<void>((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok) })
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token,
    close: () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections() }),
  }
}
