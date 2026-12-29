// 대화의 기록 칸 그림 (12/28): 노트에 질문을 하나 남겨 대화를 열고, 그 대화가 기록을 남긴 것으로 한다. 찍은 뒤 대화와 기록을 지워 뒤 화면의 수를 그대로 둔다
const NOTE = 'workbench/notes/kempe-recoloring/note.md'
const json = { 'content-type': 'application/json' }

/** 돌려주는 값: { chat, show(page), drop(page) }. 만들지 못하면 오류를 던진다 */
export async function seedChatRecords(base, rid, en) {
  const at = `${base}api/researches/${encodeURIComponent(rid)}/comments`
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(url, { method, headers: { ...(body && json),'x-rw-lang': en ? 'en' : 'ko', ...headers }, ...(body && { body: JSON.stringify(body) }) })
    if (!res.ok) throw new Error(`${method} ${new URL(url).pathname}: ${res.status} ${await res.text()}`)
    return res.json()
  }
  const target = 'note-kempe-recoloring', made = []
  const url = `${at}/${encodeURIComponent(target)}`
  const add = async (body) => {
    const { entry } = await call('POST', url, { title: en ? 'Note: Recoloring with Kempe chains' : '노트 Kempe 사슬로 다시 칠하기', source: NOTE, ...body })
    made.push(entry.id)
    return entry.id
  }
  const asked = await add({ kind: '질문', text: en ? 'Does the swap still work at degree 5?' : '차수 5에서도 색 바꾸기가 되나요?' })
  await call('POST', `${url}/${asked}/answer`)
  const answers = async () => (await call('GET', url)).comments.find((c) => c.id === asked)?.answers.length ?? 0
  const chat = (await call('GET', `${base}api/agent-chats?rid=${encodeURIComponent(rid)}`)).chats.find((c) => c.record?.id === asked)?.id
  if (!chat) throw new Error('기록의 대화가 없음')
  for (const text of en ? ['And with two chains crossing?', 'Please give one example.'] : ['사슬 둘이 만나면 어떤가요?', '예를 하나 들어 주세요.']) {
    const before = await answers()
    await call('POST', `${url}/${asked}/reply`, { text }, { 'x-rw-screen': '1' })
    for (let i = 0; i < 80 && await answers() < before + 2; i++) await new Promise((r) => setTimeout(r, 100))
  }
  const by = { by: 'claude', chat }
  await add({ ...by, kind: '메모', text: en ? 'The degree 5 cases are in the second table.' : '차수 5의 경우는 둘째 표에 있습니다.' })
  await add({ ...by, kind: '질문', text: en ? 'May I leave out case (b) in section 2?' : '2절에서 경우 (b)를 빼도 될까요?' })
  return {
    chat,
    /** 서버는 대화가 MCP로 실제로 쓴 기록만 그 대화의 것으로 본다. 여기서는 앱이 받는 기록 목록에만 쓴 대화를 적는다 */
    show: (page) => page.route('**/api/researches/*/records', async (route) => {
      const response = await route.fetch(), body = await response.json()
      for (const c of body.files.flatMap((f) => f.comments)) if (c.by && made.includes(c.id)) c.chat = chat
      await route.fulfill({ response, json: body })
    }),
    async drop(page) {
      await page.unroute('**/api/researches/*/records')
      await call('DELETE', `${base}api/agent-chats/${chat}`)
      for (const id of made) {
        const { hash } = await call('GET', url)
        await call('DELETE', `${url}/${id}?baseHash=${encodeURIComponent(hash)}&answers=true`)
      }
    },
  }
}
