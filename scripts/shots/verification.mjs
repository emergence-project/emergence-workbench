// 기계 검증의 모아 보는 화면(verification-*)을 찍으려고 예제 연구에 블록이 든 노트 하나와 그 블록을 가리키는 작업 하나를 넣는다 (명세 123).
// 다른 화면의 수를 바꾸지 않게 화면 목록 맨 끝에서만 부르고, 확장도 이때 켠다 (screens.mjs)
import fs from 'node:fs'
import path from 'node:path'

const NOTE = `# Colorings of small planar graphs

> [!theorem] Five colors suffice
> Every finite planar graph $G$ satisfies $\\chi(G) \\le 5$.
> Uses: [[#^b2c3d]], [[#^c3d4e]]
> #graph-coloring #planar-graph
<!-- rw-claim: a1b2c -->

> [!lemma] A vertex of small degree
> Every finite planar graph has a vertex of degree at most $5$.
> #planar-graph
<!-- rw-claim: b2c3d -->

> [!lemma] Two chains at once
> Two Kempe chains that share a color can always be swapped at the same time.
> #kempe-chain
<!-- rw-claim: c3d4e -->

> [!proposition] Wheels with an odd rim
> The wheel $W_{2k+1}$ satisfies $\\chi(W_{2k+1}) = 4$.
> #graph-coloring
<!-- rw-claim: d4e5f -->

> [!corollary] Disjoint unions
> If $\\chi(G) \\le k$ and $\\chi(H) \\le k$, then $\\chi(G \\sqcup H) \\le k$.
> #graph-coloring
<!-- rw-claim: e5f6g -->

> [!definition]
> A proper coloring gives the two ends of every edge different colors.
`
const claim = (n, block, statement, more) => `  - { id: C-0${n}, block: ${block}, statement: "${statement}", ${more} }\n`
const run = 'evidence: [{ kind: run, ref: R1 }]'
const ran = (...ids) => `evidence: [${ids.map((id) => `{ kind: run, ref: ${id} }`).join(', ')}]`
const TASK = `---
format: 2
title: Check the coloring lemmas
agent: claude-code
created: 2026-10-08
plan-by: user
result-at: "2026-10-09 10:20"
claims:
${claim(1, 'a1b2c', 'Five colors suffice for every finite planar graph', ran('R1', 'R2'))}${claim(2, 'b2c3d', 'A planar graph has a vertex of degree at most 5', `${run}, verdict: approve, judged-at: "2026-10-09 11:00", mark: { version: 1, at: "2026-10-09 11:00", items: [{ kind: statement, hash: "${'0'.repeat(64)}" }], more: [] }`)}${claim(3, 'c3d4e', 'Two chains that share a color can be swapped at the same time', `${ran('R3')}, negative: true`)}${claim(4, 'd4e5f', 'Odd wheels need four colors', 'evidence: []')}---

## 1. 목표 · 완료 조건 · 계획

Check the lemmas of the coloring note by computation.

## 2. 결론

## 3. 과정

## 4. 남은 문제 · 다음 일

## 5. 사용자 의견
`

const runLine = (id, cmd, result, finding) => `${JSON.stringify({ format: 1, id, at: '2026-10-09T01:10:00.000Z', agent: 'claude-code', requestId: `shots-${id}`, kind: 'calc', cmd, result, env: { host: 'sample', locks: [] }, finding })}\n`
const RUN = runLine('R1', 'python check_colorings.py --max-vertices 9', 'No counterexample among planar graphs with up to 9 vertices', { method: 'numeric', result: 'none-found', coverage: 'sample', range: '2,000 random planar graphs, up to 9 vertices', tool: 'NetworkX' })
  + runLine('R2', 'python average_degree.py', '6 - 12/v is below 6', { method: 'symbolic', result: 'holds', assumes: ['v >= 3'], tool: 'SymPy' })
  + runLine('R3', 'python kempe_swap.py', 'The second swap breaks the coloring', { method: 'numeric', result: 'counterexample', at: 'the Errera graph, 17 vertices', tool: 'exact search' })

export async function seedVerification(base, repo) {
  const put = (rel, text) => { const f = path.join(repo, 'workbench', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
  put('notes/small-planar-colorings/note.md', NOTE)
  put('notes/small-planar-colorings/note.yaml', 'name: Small planar colorings\n')
  put('tasks/2026-10-08-coloring-lemmas.md', TASK)
  put('tasks/2026-10-08-coloring-lemmas.runs.jsonl', RUN)
  // 판정 단추는 형식 2 쓰기를 켠 저장소에서만 보인다
  const yaml = path.join(repo, 'workbench/research.yaml')
  if (!/^task-format:/m.test(fs.readFileSync(yaml, 'utf8'))) fs.appendFileSync(yaml, '\ntask-format: 2\n')
  const r = await fetch(`${base}api/plugins/verification`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ installed: true }) })
  if (!r.ok) throw new Error(`확장을 켜지 못함 (${r.status})`)
}
