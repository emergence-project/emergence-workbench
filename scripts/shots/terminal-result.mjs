// 「터미널에서 실행」으로 넣은 명령이 끝나 대화가 결과를 읽은 장면 (1/1 피드백 13:38). 대화의 줄과 셸을 모두 지어낸다: 셸을 열 수 없는 곳에서도 같은 그림이다
let on = false

export async function showTerminalResult(page, chat, en) {
  const at = (s) => new Date(Date.now() - 300_000 + s * 1000).toISOString()
  const command = 'git push origin backup/example'
  const out = ['error: src refspec backup/example does not match any', "error: failed to push some refs to 'https://github.com/example/notes.git'"]
  const items = [
    { kind: 'user', at: at(0), text: en ? 'Push the backup branch' : '백업 브랜치를 올려 줘' },
    { kind: 'text', at: at(5), text: `${en ? 'Run this command. I read the result when it ends and continue.' : '아래 명령을 실행해 주세요. 끝나면 결과를 읽고 이어서 하겠습니다.'}\n\n\`\`\`bash\n${command}\n\`\`\`` },
    { kind: 'result', at: at(6), ok: true, seconds: 6 },
    { kind: 'user', at: at(30), auto: true, text: en ? 'Automatic · the command ended, read 3 terminal lines' : '자동 알림 · 명령이 끝나 터미널 출력 3줄 읽음', attach: [{ kind: 'terminal', ref: '', label: en ? 'Terminal output' : '터미널 출력', text: [`% ${command}`, ...out].join('\n') }] },
    { kind: 'text', at: at(36), text: en ? 'The push failed: this computer does not have that branch.' : '올리지 못했습니다. 이 컴퓨터에는 그 브랜치가 없습니다.' },
    { kind: 'result', at: at(37), ok: true, seconds: 7 },
  ]
  await page.goto('about:blank')
  await page.route(/\/api\/agent-chats\//, async (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() !== 'GET' || !pathname.endsWith(`/${encodeURIComponent(chat)}`)) return route.fallback()
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, state: 'idle', items } } : body })
  })
  on = true
  await page.routeWebSocket(/\/api\/terminal\/ws/, (ws) => {
    if (!on) { ws.connectToServer(); return }
    const send = (m) => ws.send(JSON.stringify(m))
    send({ t: 'start', id: 'shot-shell', rid: 'sample', cwd: '/example/notes', shell: '/bin/zsh' })
    send({ t: 'out', d: `% ${command}\r\n\u001b[31m${out.join('\r\n')}\u001b[0m\r\n% ` })
    send({ t: 'run', state: 'sent' })
  })
}

/** 다음 화면은 실제 셸로 */
export async function dropTerminalResult(page) {
  on = false
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.goto('about:blank')
}
