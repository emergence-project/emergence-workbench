// 답 없이 끊긴 차례의 안내 말풍선 장면 (12/27): 예제 앱 고치기 대화의 줄을, 재시작으로 끊긴 차례 · 묻기만 한 차례 · 비정상으로 끝난 차례로 바꿔 보인다
export async function showStopped(page, chat, en) {
  const at = (s) => new Date(Date.now() - 600_000 + s * 1000).toISOString()
  const items = [
    { kind: 'user', at: at(0), text: en ? 'Keep the export menu from being cut off' : '내보내기 메뉴가 잘리지 않게 고쳐 줘' },
    { kind: 'step', at: at(5), tool: 'Read', summary: 'apps/web/src/NoteHead.tsx' },
    { kind: 'edit', at: at(15), file: 'apps/web/src/NoteHead.tsx', parts: [], added: 12, removed: 3 },
    { kind: 'step', at: at(20), tool: 'Bash', summary: 'pnpm type-check' },
    { kind: 'error', at: at(25), text: en ? 'Stopped because the app restarted. Send a message to continue' : '앱이 다시 켜져 멈췄습니다. 이어서 지시하면 다시 시작합니다' },
    { kind: 'user', at: at(60), text: en ? 'Why did it stop?' : '왜 멈췄어?' },
    { kind: 'text', at: at(66), text: en ? 'The app restarted and cut off the turn before. I changed no files this time.' : '앱이 다시 켜지면서 앞 차례가 끊겼습니다. 이번에는 파일을 고치지 않았습니다.' },
    { kind: 'result', at: at(68), ok: true, seconds: 8 },
    { kind: 'user', at: at(90), text: en ? 'Go on' : '이어서 해 줘' },
    { kind: 'step', at: at(95), tool: 'Bash', summary: 'pnpm type-check' },
    { kind: 'error', at: at(110), crash: true, text: en ? 'Claude Code process exited with code 1' : 'Claude Code 프로세스가 비정상으로 끝났습니다 (코드 1)' },
  ]
  await page.goto('about:blank')
  await page.route(/\/api\/agent-chats\//, async (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() !== 'GET' || !pathname.endsWith(`/${encodeURIComponent(chat)}`)) return route.fallback()
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, state: 'error', items } } : body })
  })
}
