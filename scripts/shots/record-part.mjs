// 할 일에 이어지고 화면 부위를 가리키는 질문 하나 (12/28): 펼친 카드 위의 할 일 · 부위 줄. 맨 끝 화면이라 지우지 않는다
export async function seedPartRecord(base, rid, en) {
  const add = async (body) => {
    const res = await fetch(`${base}api/researches/${encodeURIComponent(rid)}/comments/project`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': en ? 'en' : 'ko' }, body: JSON.stringify({ title: en ? 'Project' : '프로젝트', ...body }) })
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
    return (await res.json()).entry.id
  }
  const todo = await add({ kind: '할 일', text: en ? 'Redraw the figure of the two chains' : '사슬 둘의 그림 다시 그리기' })
  return add({ kind: '질문', by: 'claude', todo, part: '첫 화면 위젯', partText: en ? 'To-do' : '할 일', text: en ? 'Which of the two chains goes in front?' : '두 사슬 가운데 어느 것을 앞에 그릴까요?' })
}
