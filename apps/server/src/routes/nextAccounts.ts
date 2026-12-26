// 이어서 할 계정 (명세 137): 설정 › 에이전트에서 한도에 걸렸을 때 이을 계정의 차례와 「여기까지 쓰기」
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/nextAccounts'
import { knownOnly, parseBody, replies } from '../contract.js'
import { DEVICE_KEY_HEADER, type ServerConfig } from '../deviceServer.js'
import { t } from '../i18n.js'
import type { NextAccounts } from '../nextAccounts.js'
import { ServerRefused, askServer } from '../serverRelay.js'
import { WorkbenchError } from '../workbench.js'
import { byUser, type AccountsRelay } from './claudeAccounts.js'

const PATH = '/api/next-accounts'

/** 대화가 서버에서 도는 맥이면 서버의 목록을 읽고 고친다 (claudeAccounts.ts의 대화 종류별 계정과 같다) */
export function registerNextAccounts(app: FastifyInstance, next: NextAccounts, relay: AccountsRelay): void {
  const remoteFor = (req: FastifyRequest): ServerConfig | null => (req.headers[DEVICE_KEY_HEADER] === undefined ? relay.remote() : null)
  const fromServer = async (cfg: ServerConfig, init: { method?: string; body?: unknown }): Promise<C.NextAccounts> => {
    try { return C.NextAccounts.parse(knownOnly(C.NextAccounts, await askServer(cfg, PATH, init, relay.fetch))) } catch (e) { throw new WorkbenchError(e instanceof ServerRefused ? 409 : 503, e instanceof Error ? e.message : String(e)) }
  }
  app.get(PATH, replies(C.NextAccounts), async (req): Promise<C.NextAccounts> => { const cfg = remoteFor(req); return cfg ? fromServer(cfg, {}) : next.state() })
  app.put(PATH, replies(C.NextAccounts), async (req): Promise<C.NextAccounts> => {
    // 어느 계정을 얼마나 쓸지는 사용자가 정한다. 서버로 넘어온 것은 넘긴 컴퓨터가 여기서 이미 보았다
    if (!byUser(req, relay)) throw new WorkbenchError(403, t('이어서 할 계정은 사용자가 설정 화면에서 정합니다', 'The user sets the accounts to continue on in Settings'))
    const b = parseBody(C.NextAccountsBody, req.body), cfg = remoteFor(req)
    return cfg ? fromServer(cfg, { method: 'PUT', body: b }) : next.set(b.list)
  })
}
