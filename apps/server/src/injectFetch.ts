import type { FastifyInstance } from 'fastify'

/** 앱 MCP가 같은 프로세스에서 앱 API를 부를 때: 네트워크 대신 fastify inject. more = 요청마다 더 붙일 머리 */
export function injectFetch(app: FastifyInstance, more?: Record<string, string>): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.href : url.url)
    const res = await app.inject({
      method: (init?.method ?? 'GET') as 'GET',
      url: u.pathname + u.search,
      headers: { ...(init?.headers as Record<string, string> | undefined), ...more },
      ...(init?.body !== undefined && { payload: init.body as string }),
    })
    return new Response(res.body, { status: res.statusCode, headers: { 'content-type': String(res.headers['content-type'] ?? 'application/json') } })
  }) as typeof fetch
}
