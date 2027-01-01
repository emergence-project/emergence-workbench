// 서버로 정한 다른 컴퓨터에 이어진 폰을 이 컴퓨터의 설정에서 보고 끊는다 (명세 187). 폰은 보통 서버에 잇는데, 목록은 폰이 이어진 컴퓨터에만 있다.
// 서버에는 기기 열쇠로 묻고, 바꾸는 것은 사용자의 화면에서 온 것만 넘긴다. 폰의 열쇠나 지문은 이 컴퓨터에 두지 않는다.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/phone'
import { knownOnly, parseBody, replies } from '../contract.js'
import { freshFetch } from '../freshFetch.js'
import { t } from '../i18n.js'
import { askServer, remoteServer, ServerAnswered, serverName, ServerUnreachable, type RelayOptions } from '../serverRelay.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'

const whyNot = (e: unknown): string => e instanceof ServerUnreachable ? t('서버에 닿지 않습니다', 'The server is out of reach')
  : e instanceof ServerAnswered && [403, 404].includes(e.status) ? t('서버의 앱이 옛 버전입니다. 서버를 업데이트하세요', 'The app on the server is an old version. Update the server')
  : e instanceof ServerAnswered && e.status === 401 ? t('이 컴퓨터가 가진 서버의 열쇠가 맞지 않습니다. 개인 저장소를 맞춘 뒤 다시 시도하세요', 'The server key on this computer does not match. Sync the personal repository and try again')
  : e instanceof Error ? e.message : String(e)

/** 서버로 넘길 주소의 마지막 칸. 기기(16진수)와 지문(base64url)의 id 꼴만: 「..」 같은 글이 다른 길을 부르지 않게 */
const part = (id: string): string => {
  if (!/^[\w-]+$/.test(id)) throw new WorkbenchError(400, t('기기를 찾지 못했습니다', 'Device not found'))
  return id
}

export function registerPhoneServer(app: FastifyInstance, opts: RelayOptions & { chatPlace?: { fetch?: typeof fetch } }): void {
  const ask = async (path: string, init?: { method: string; body: unknown }): Promise<C.ServerPhones> => {
    const cfg = remoteServer(opts)
    if (!cfg) return { server: null }
    // 이 컴퓨터가 서버의 폰이 될 수는 없다: 지문 등록은 권하지 않는다
    const phones = C.PhoneLinks.parse(knownOnly(C.PhoneLinks, await askServer(cfg, path, init, opts.chatPlace?.fetch ?? freshFetch)))
    return { server: { name: serverName(cfg), phones: { ...phones, offer: false } } }
  }
  const change = async (req: FastifyRequest, path: string, body: unknown): Promise<C.ServerPhones> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('연결된 폰과 지문은 사용자가 설정 화면에서만 바꿉니다', 'Only the user changes connected phones and fingerprints, on the settings screen'))
    try { return await ask(path, { method: 'DELETE', body }) } catch (e) { throw new WorkbenchError(502, whyNot(e)) }
  }
  app.get('/api/phone/server', replies(C.ServerPhones), async (): Promise<C.ServerPhones> => {
    const cfg = remoteServer(opts)
    try { return await ask('/api/phone/links') } catch (e) { return { server: cfg && { name: serverName(cfg), error: whyNot(e) } } }
  })
  app.delete<{ Params: { id: string } }>('/api/phone/server/links/:id', replies(C.ServerPhones), async (req): Promise<C.ServerPhones> =>
    change(req, `/api/phone/links/${part(req.params.id)}`, parseBody(C.PhoneCut, req.body ?? {})))
  app.delete<{ Params: { id: string } }>('/api/phone/server/passkeys/:id', replies(C.ServerPhones), async (req): Promise<C.ServerPhones> =>
    change(req, `/api/phone/passkeys/${part(req.params.id)}`, {}))
}
