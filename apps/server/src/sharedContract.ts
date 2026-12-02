// 버전이 다를 때 읽기만 (2026-11-29 결정 14): 기기와 서버의 계약 번호(@rw/core/contract/sharedVersion)가 다르면
// 그 기기는 서버의 함께 쓰는 상태(에이전트 대화 · 중앙 · 방 · 피드백 맡기기 · 함께 쓰는 설정)를 읽기만 하고 「업데이트」를 안내받는다.
// 옛 버전이 모르는 칸을 지우거나, 새 버전이 옛 서버가 모르는 모양으로 써서 상태가 깨지지 않게.
// - 기기 쪽: 서버로 보내는 요청에 자기 번호를 붙이고(CONTRACT_HEADER), 서버의 번호는 기기 알림의 답에서 안다 (routes/devices.ts)
// - 서버 쪽: 다른 컴퓨터가 보낸 고치는 요청의 번호가 다르면 409로 돌려보낸다 (registerContractGuard)
import type { FastifyInstance } from 'fastify'
import { SHARED_CONTRACT, contractGap, type ContractGap } from '@rw/core/contract/sharedVersion'
import { DEVICE_KEY_HEADER } from './deviceServer.js'
import { t } from './i18n.js'

export const CONTRACT_HEADER = 'x-rw-contract'
/** 서버로 보내는 요청에 붙일 머리 */
export const contractHeader = (): Record<string, string> => ({ [CONTRACT_HEADER]: String(SHARED_CONTRACT) })

/** 기기끼리의 알림 · 로그아웃 · 「지금 업데이트」는 버전이 달라도 받는다: 업데이트를 전하는 길이 이것이다 (칸은 knownOnly로 고른다) */
const DEVICE_PREFIX = '/api/devices/'
const READS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** 다른 컴퓨터가 서버의 함께 쓰는 상태를 고치려는 요청인가: 기기 열쇠가 붙었고, 읽기가 아니고, 기기 알림이 아니다 */
export function sharedWrite(method: string, url: string, headers: Record<string, string | string[] | undefined>): boolean {
  if (headers[DEVICE_KEY_HEADER] === undefined || READS.has(method.toUpperCase())) return false
  const p = url.split('?')[0] ?? ''
  return p.startsWith('/api/') && !p.startsWith(DEVICE_PREFIX)
}

/** 읽기만일 때의 안내. side = 이 글을 쓰는 쪽 (here: 기기가 자기 사용자에게, server: 서버가 요청을 보낸 기기에게), name = 서버 이름 */
export function readOnlyNote(gap: ContractGap, side: 'here' | 'server', name?: string): string {
  const sv = name ? t(`서버(${name})`, `the server (${name})`) : t('서버', 'the server')
  if (gap.older === 'here') return side === 'here'
    ? t(`이 컴퓨터의 앱이 ${sv}보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 이 컴퓨터의 앱을 업데이트해 주세요 (설정 › 앱 기본정보)`, `This computer's app is older than ${sv}, so conversations and settings on the server are read-only here. Update the app on this computer (Settings › About this app)`)
    : t('요청을 보낸 컴퓨터의 앱이 서버보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 그 컴퓨터의 앱을 업데이트해 주세요 (설정 › 앱 기본정보)', 'The computer that sent this runs an older app than the server, so conversations and settings on the server are read-only there. Update the app on that computer (Settings › About this app)')
  return side === 'here'
    ? t(`${sv}의 앱이 이 컴퓨터보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 설정 › 고급 › 여러 기기로 쓰기에서 서버에 「지금 업데이트」를 보내 주세요`, `The app on ${sv} is older than this computer's, so conversations and settings on the server are read-only here. Send "Update now" to the server in Settings › Advanced › Use on several devices`)
    : t('서버의 앱이 요청을 보낸 컴퓨터보다 옛 버전이라 서버의 대화 · 설정을 읽기만 합니다. 설정 › 고급 › 여러 기기로 쓰기에서 서버에 「지금 업데이트」를 보내 주세요', 'The server runs an older app than the computer that sent this, so conversations and settings on the server are read-only there. Send "Update now" to the server in Settings › Advanced › Use on several devices')
}

/**
 * 서버 쪽 문지기: 다른 컴퓨터가 보낸 고치는 요청의 계약 번호가 이 서버와 다르면 받지 않는다 (409).
 * 번호 머리가 없는 요청(번호가 생기기 전의 앱)은 1로 본다. 열쇠 검사(appKey.ts) 뒤에 건다
 */
export function registerContractGuard(app: FastifyInstance, mine: number = SHARED_CONTRACT): void {
  app.addHook('onRequest', async (req, reply) => {
    if (!sharedWrite(req.method, req.url, req.headers)) return
    // 기기 쪽에서 보면 here = 보낸 컴퓨터, server = 이 컴퓨터
    const gap = contractGap(req.headers[CONTRACT_HEADER], mine)
    if (gap) return reply.status(409).send({ error: readOnlyNote(gap, 'server') })
  })
}
