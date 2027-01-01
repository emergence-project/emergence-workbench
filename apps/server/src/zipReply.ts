// 대화 목록을 압축해 보낸다 (12/31): 다른 컴퓨터 · 폰으로 가는 느린 길에서 몇 MB가 4분의 1쯤으로 준다. 화면 코드의 압축은 static.ts에 있다
import { promisify } from 'node:util'
import zlib from 'node:zlib'
import type { onSendAsyncHookHandler } from 'fastify'

const gzip = promisify(zlib.gzip)
/** 이보다 작은 답은 줄여도 얻는 것이 없다 */
const MIN = 1024

/** 경로 하나에 거는 onSend. 앱 전체의 onSend(응답을 글로 보는 contract.ts checkReplies)보다 뒤에 돈다 */
export const zipReply: onSendAsyncHookHandler = async (req, reply, payload) => {
  if (reply.hasHeader('content-encoding')) return payload
  if (!(typeof payload === 'string' || Buffer.isBuffer(payload)) || Buffer.byteLength(payload) < MIN) return payload
  void reply.header('vary', 'accept-encoding')
  if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) return payload
  const body = await gzip(payload)
  // 길이를 먼저 적어 둔 답이면 준 길이로 고친다
  void reply.header('content-encoding', 'gzip').header('content-length', body.length)
  return body
}
