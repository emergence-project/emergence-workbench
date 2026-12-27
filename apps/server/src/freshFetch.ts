// 요청마다 새 연결을 여는 fetch (12/28 「지금 맥북에서 보는 중인데 왜 안닿는거지..?」).
// Node의 fetch는 연결을 남겨 두고 다시 쓴다. 노트북이 잠들었거나 네트워크가 바뀐 동안 끊긴 연결도 남아 있어서,
// 깨어난 뒤의 첫 요청이 그 죽은 연결로 나가면 서버가 멀쩡해도 시간 제한까지 답이 없다. 죽은 연결이 여럿이면 다시 물어도 또 그렇다.
// 가끔 한 번 묻는 요청(serverRelay.ts)은 연결을 다시 쓸 까닭이 없으므로 남기지 않는다
import http from 'node:http'
import https from 'node:https'

/** 답에 몸을 둘 수 없는 상태 (Response가 받지 않는다) */
const NO_BODY = new Set([204, 205, 304])

/** 글로 된 몸만 보낸다. 다른 주소로 넘기는 답(3xx)은 따라가지 않고 그대로 돌려준다 */
export const freshFetch: typeof fetch = (input, init) => new Promise<Response>((resolve, reject) => {
  const url = new URL(input instanceof Request ? input.url : input)
  const signal = init?.signal ?? undefined
  const fail = (e: unknown) => reject(signal?.aborted ? signal.reason : e)
  const body = typeof init?.body === 'string' ? init.body : undefined
  const headers = Object.fromEntries(new Headers(init?.headers))
  if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body))
  const req = (url.protocol === 'https:' ? https : http).request(url, { method: init?.method ?? 'GET', agent: false, headers, ...(signal && { signal }) }, (res) => {
    const parts: Buffer[] = []
    res.on('data', (d: Buffer) => parts.push(d))
    res.on('error', fail)
    res.on('end', () => {
      const status = res.statusCode ?? 502
      const type = res.headers['content-type']
      resolve(new Response(NO_BODY.has(status) ? null : Buffer.concat(parts), { status, ...(type && { headers: { 'content-type': type } }) }))
    })
  })
  req.on('error', fail)
  req.end(body)
})
