// 고침 검토 화면(review)을 찍으려고 예제 연구노트에 에이전트 고침을 넣었다가, 찍은 뒤 되돌린다 (다른 화면 그림이 바뀌지 않게)
import fs from 'node:fs'
import path from 'node:path'
const FILE = 'workbench/notes/kempe-recoloring/note.md'
/** 확인된 노트(해결). 이름으로 고른다: 목록은 수정 시각의 차례인데, 예제는 노트를 한꺼번에 복사해 그 차례가 컴퓨터마다 다르다 (1/1) */
const SOLVED = 'workbench/topics/kempe/degree-five/main.tex'

async function call(base, url, init) {
  const res = await fetch(base + url, init)
  return { status: res.status, body: await res.json().catch(() => null) }
}
const post = (base, url, payload) => call(base, url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })

/**
 * 본문 문단 하나에 한 문장을 덧붙이고, 그 뒤에 새 문단 하나를 넣고, 다른 절 문단에 낱말 하나를 더한다. 확인된 노트(해결)에는 제안 하나. 하나라도 넣지 못하면 까닭을 돌려준다.
 * chat을 주면 그 대화의 차례로 쓰고, 이어서 대화 밖의 고침 하나를 더 넣는다 (묶음 둘, 12/23)
 */
export async function seedAgentEdits(base, rid, lang, chat, { heading: withHeading = false } = {}) {
  const part = await call(base, `api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(FILE)}`)
  if (part.status !== 200) return `읽지 못함 ${part.status}`
  const { content, hash } = part.body
  const para = content.split(/\n\s*\n/).map((p) => p.trim()).find((p) => /^[^#$!<*|\-\d]/.test(p) && p.length > 20)
  if (!para) return '고칠 문단 없음'
  // 그린 글 보기(수식 · 굵은 글씨)가 그림에 보이게
  const add = lang === 'en' ? ' Each **component** $H_{ab}$ can be swapped on its own.' : ' 각 **성분** $H_{ab}$는 따로 바꿀 수 있다.'
  const extra = lang === 'en' ? 'Whether four colors suffice is not checked yet.' : '네 색으로 줄일 수 있는지는 아직 확인하지 않았다.'
  // 다른 절의 문단에서는 낱말 하나만 더한다 (절 헤더가 둘, 바뀐 낱말만 칠한 모습이 보이게)
  const [word, worded] = lang === 'en' ? ['on a triangulation', 'on a planar triangulation'] : ['삼각분할에서', '평면 삼각분할에서']
  // 첫 고침에는 이유 한 줄 (10/14: 후 칸 아래에 옅게 보인다)
  const reason = lang === 'en' ? 'The swap step was too terse to follow.' : '바꾸는 단계가 짧아 따라가기 어려워 풀어 썼습니다.'
  const edits = [{ old: para, new: `${para}${add}\n\n${extra}`, reason }, ...(content.split(word).length === 2 ? [{ old: word, new: worded }] : [])]
  // heading(그림을 찍을 때): 마지막 절의 제목을 바꾼다. 떼어 보인 제목에 노트와 다른 번호(1)가 붙지 않는지 보인다 (12/28)
  const heading = withHeading && content.split('\n').filter((l) => /^## /.test(l)).at(-1)
  if (heading && content.split(heading).length === 2) edits.push({ old: heading, new: lang === 'en' ? '## Next steps' : '## 앞으로 할 일' })
  const w = await post(base, 'api/agent-edits/write', { target: { kind: 'note', rid, file: FILE }, baseHash: hash, edits, agent: 'claude-code', ...(chat && { chat }), summary: lang === 'en' ? 'Clarify the swap and note an open question' : '바꾸기를 풀어 쓰고 남은 질문을 적음' })
  if (w.status !== 200) return `쓰지 못함 ${w.status}`
  if (chat) {
    const more = lang === 'en' ? 'The check for degree 6 is still missing.' : '차수 6의 확인은 아직 없다.'
    const w2 = await post(base, 'api/agent-edits/write', { target: { kind: 'note', rid, file: FILE }, baseHash: w.body.hash, edits: [{ old: extra, new: `${extra}\n\n${more}` }], agent: 'codex', summary: lang === 'en' ? 'Note the missing case' : '빠진 경우를 적음' })
    if (w2.status !== 200) return `둘째 고침을 쓰지 못함 ${w2.status}`
  }
  const notes = await call(base, `api/researches/${encodeURIComponent(rid)}/notes`)
  const solved = (notes.body?.notes ?? []).find((n) => n.file === SOLVED)
  if (solved?.status !== 'solved') return `확인된 노트가 없음: ${SOLVED} (${solved?.status ?? `목록 ${notes.status}에 없음`})`
  const r = await call(base, `api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(SOLVED)}`)
  if (r.status !== 200) return `확인된 노트를 읽지 못함 ${r.status}`
  const old = r.body.content.split('\n').find((l) => l.trim().length > 8 && !/^[%#-]/.test(l.trim()))
  if (!old) return '확인된 노트에 고칠 줄 없음'
  const w3 = await post(base, 'api/agent-edits/write', { target: { kind: 'note', rid, file: SOLVED }, baseHash: r.body.hash, edits: [{ old, new: `${old} ` }], agent: 'claude-code', summary: lang === 'en' ? 'Fix a typo in the proof' : '증명의 오타 고치기' })
  if (w3.status !== 200) return `확인된 노트의 고침을 쓰지 못함 ${w3.status}`
  return w3.body.suggested === 1 ? null : `확인된 노트의 고침이 제안 하나가 되지 않음: ${JSON.stringify(w3.body)}`
}

/** 긴 문단 하나를 통째로 다시 쓴다 (12/28 피드백): 「수정 검토」 칸에서 이전 글과 새 글이 끝까지 보이는지 본다. 새 글은 LONG_END로 끝난다 */
export const LONG_END = { ko: '여기까지가 이 노트의 범위다.', en: 'This is where the scope of the note ends.' }
export async function seedLongEdit(base, rid, lang) {
  const part = await call(base, `api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(FILE)}`)
  if (part.status !== 200) return `읽지 못함 ${part.status}`
  const { content, hash } = part.body
  const old = content.split(/\n\s*\n/).map((p) => p.trim()).find((p) => /^[^#$!<*|\-\d]/.test(p) && p.length > 20)
  if (!old) return '고칠 문단 없음'
  const text = lang === 'en'
    ? `**Definition.** A *Kempe chain* is a connected component of the subgraph spanned by two colors. Swapping the two colors on one chain gives another proper coloring, because no edge leaves the chain toward either color. **Scope.** We use this only at a vertex $v$ of degree five in a planar triangulation, where the five neighbors already carry a coloring of $G - v$. Two chains that start at $v_1$ and $v_2$ cannot cross in the plane, so at least one swap frees a color for $v$. The case of four colors needs two swaps at once, and the chains may tangle; that case is left open here. **Sources.** The argument follows the textbook proof, and the figure and the counting of charges were added in this note. ${LONG_END.en}`
    : `**정의.** *Kempe 사슬*은 두 색만 남긴 부분그래프의 연결 성분이다. 사슬 하나에서 두 색을 맞바꾸어도 여전히 올바른 색칠이다. 사슬 밖으로 나가는 변의 끝에는 그 두 색이 없기 때문이다. **범위.** 이 노트는 평면 삼각분할에서 차수 5인 꼭짓점 $v$에만 이것을 쓴다. 이웃 다섯은 이미 $G - v$의 색칠을 갖고 있다. $v_1$과 $v_2$에서 나온 두 사슬은 평면에서 서로 가로지를 수 없으므로, 적어도 한 번의 바꾸기로 $v$에 쓸 색이 하나 남는다. 네 색의 경우는 바꾸기 둘을 함께 해야 하고 두 사슬이 엉킬 수 있어 여기서는 다루지 않는다. **출처.** 논증은 교과서의 증명을 따랐고, 그림과 전하의 셈은 이 노트에서 더했다. ${LONG_END.ko}`
  const w = await post(base, 'api/agent-edits/write', { target: { kind: 'note', rid, file: FILE }, baseHash: hash, edits: [{ old, new: text, reason: lang === 'en' ? 'Put the definition and the scope first.' : '정의와 범위를 앞에 두었습니다.' }], agent: 'claude-code', summary: lang === 'en' ? 'Rewrite the goal' : '목표를 다시 씀' })
  return w.status === 200 ? null : `쓰지 못함 ${w.status}`
}

/** 바뀐 곳에서 묻기 (10/14): 첫 바뀐 곳에 질문 하나와 에이전트의 답을 넣는다. 답은 기록 파일에 직접 덧붙인다 (앱이 Claude를 부르지 않게) */
let talkFile = null
export async function seedEditTalk(base, rid, lang) {
  const key = `note:${rid}:${FILE}`
  const v = (await call(base, `api/agent-edits/review?key=${encodeURIComponent(key)}`)).body?.review
  if (!v?.record) return '고침 검토가 없음'
  const h = v.hunks[0]
  const repo = ((await call(base, 'api/researches')).body?.researches ?? []).find((r) => r.id === rid)?.path
  if (!repo) return '연구 폴더를 찾지 못함'
  const file = path.join(repo, 'workbench/comments', `${v.record.target}.md`)
  talkFile = { file, before: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null }
  const q = lang === 'en' ? 'Why mention $H_{ab}$ here? It is not defined until the next section.' : '$H_{ab}$를 여기서 왜 말해? 다음 절에서야 정의되는데.'
  const r = await post(base, `api/researches/${encodeURIComponent(rid)}/comments/${encodeURIComponent(v.record.target)}`, { kind: '질문', title: v.record.title, source: v.record.source, quote: h.current, edit: '질문', editBase: h.base.slice(0, 200), text: q })
  if (r.status !== 200) return `묻지 못함 ${r.status}`
  const a = lang === 'en' ? 'Each component of the two-colored subgraph is swapped independently; naming it $H_{ab}$ now lets the next section refer back to it. I can move the definition up if you prefer.' : '두 색 부분그래프의 성분마다 따로 바꾼다는 점을 여기서 이름 붙여 두면 다음 절이 그대로 가리킬 수 있어서입니다. 정의를 앞으로 옮기는 편이 낫다면 수정으로 알려 주세요.'
  fs.appendFileSync(file, `\n### 답 · claude-code · 2026-10-14 13:40\n\n${a}\n\n- 상태: 답함\n`)
  return null
}

/** 개념노트에 이미 들어간 고침과 거기서 주고받은 말 (12/28): 문단 하나를 고치고 질문과 답을 그 개념노트의 기록에 넣는다.
 * 예제 노트는 「확인 뒤 고침」이라 에이전트의 고침이 제안이 된다(명세 156). 고치는 동안만 확인을 떼어, 확인하기 전에 들어간 고침으로 만든다 */
const CONCEPT_TALK = 'api/researches/_library/comments/concept-graph-coloring'
let conceptTalk = null
export async function seedConceptTalk(base, lang, sandbox) {
  const en = lang === 'en', id = 'graph-coloring'
  const file = path.join(sandbox, 'shared-library', 'concepts', `${id}.md`), text = fs.readFileSync(file, 'utf8')
  const checked = /^checked:\n(?: {2}.*\n)+/m.exec(text)?.[0] ?? ''
  fs.writeFileSync(file, text.replace(checked, ''))
  const hash = (await call(base, `api/concepts/${id}`)).body?.hash
  const w = await post(base, 'api/agent-edits/write', { target: { kind: 'concept', id }, baseHash: hash, agent: 'claude-code', edits: [{ old: 'Counting with the', new: 'Counting edges with the', reason: en ? 'Says what is counted' : '무엇을 세는지 적음' }] })
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('\n---\n', () => `\n${checked}---\n`))
  if (w.status !== 200) return `개념노트를 고치지 못함 ${w.status}`
  const v = (await call(base, `api/agent-edits/review?key=concept:${id}`)).body?.review, h = v?.hunks[0]
  if (!v?.record || !h) return '개념노트의 고침 검토가 없음'
  const q = await post(base, CONCEPT_TALK, { kind: '질문', title: v.record.title, source: v.record.source, quote: h.current, edit: '수정', editBase: h.base.slice(0, 200), text: en ? 'Why edges, and not faces?' : '면이 아니라 변을 세는 까닭은?' })
  if (q.status !== 200) return `개념노트에 묻지 못함 ${q.status}`
  conceptTalk = (await call(base, CONCEPT_TALK)).body.comments.at(-1).id
  const a = await post(base, `${CONCEPT_TALK}/${conceptTalk}/answers`, { by: 'claude-code', body: en ? 'The bound on $\\chi$ comes from $|E| \\le 3|V| - 6$, so the edges are what the formula has to count.' : '$\\chi$의 상한은 $|E| \\le 3|V| - 6$에서 나오므로, 공식으로 세는 것은 변입니다.' })
  return a.status === 200 ? null : `개념노트의 답을 넣지 못함 ${a.status}`
}

/** 넣은 고침을 모두 되돌리고 쓰기 시도를 지운다 */
export async function clearAgentEdits(base) {
  if (conceptTalk) {
    const { hash } = (await call(base, CONCEPT_TALK)).body ?? {}
    await call(base, `${CONCEPT_TALK}/${conceptTalk}?baseHash=${hash}`, { method: 'DELETE' })
    conceptTalk = null
  }
  if (talkFile) {
    if (talkFile.before === null) fs.rmSync(talkFile.file, { force: true })
    else fs.writeFileSync(talkFile.file, talkFile.before)
    talkFile = null
  }
  const list = await call(base, 'api/agent-edits')
  for (const a of list.body?.attempts ?? []) await call(base, `api/agent-edits/attempts?key=${encodeURIComponent(a.key)}`, { method: 'DELETE' })
  for (const r of list.body?.reviews ?? []) {
    for (let i = 0; i < 20; i++) {
      const v = (await call(base, `api/agent-edits/review?key=${encodeURIComponent(r.key)}`)).body?.review
      if (!v) break
      await post(base, 'api/agent-edits/review', { key: r.key, hash: v.hash, hunk: v.hunks[0].id, action: 'revert' })
    }
  }
}
