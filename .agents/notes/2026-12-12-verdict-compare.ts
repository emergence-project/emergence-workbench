// 명세 57 판정 비교 (2026-12-12): 같은 글 묶음을 두 판(main · 고친 판)의 judge · heavyOf · criticalCard 에 넣고 칸마다 견준다.
// 명령은 돌리지 않는다. 문맥은 명세 43 재현 스크립트(2026-12-10-command-verdict-holes.ts)와 같은 아홉이다.
// 1) 글 묶음 만들기 (고친 판에서): cd apps/server && npx tsx ../../.agents/notes/2026-12-12-verdict-compare.ts corpus /tmp/corpus.json
// 2) 판마다 판정: cd <판>/apps/server && RW_LANG=ko npx tsx <이 파일> judge /tmp/corpus.json /tmp/<판>.json
// 3) 견주기: npx tsx <이 파일> diff /tmp/main.json /tmp/new.json
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

process.env.RW_LANG = 'ko'
const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const [mode, a, b] = process.argv.slice(2)

/** 기존 테스트 파일과 재현 스크립트의 따옴표 글 모두 (명세 43 --estimate 와 같은 읽기), 그리고 흔한 줄 */
function corpus(out: string): void {
  const files = [
    ...fs.readdirSync(path.join(root, 'apps/server/src')).filter((f) => /^(agentPolicy.*|critical.*|agentSandbox.*)\.test\.ts$/.test(f)).map((f) => `apps/server/src/${f}`),
    ...fs.readdirSync(path.join(root, 'packages/core/src')).filter((f) => /^chat-.*\.test\.ts$/.test(f)).map((f) => `packages/core/src/${f}`),
    '.agents/notes/2026-12-10-command-verdict-holes.ts',
  ]
  const strs = new Set<string>()
  for (const f of files) {
    const s = fs.readFileSync(path.join(root, f), 'utf8')
    for (const m of s.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const v = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\\(['"`\\])/g, '$1')
      if (v.length > 2 && v.length < 400 && /[a-z]/.test(v)) strs.add(v)
    }
  }
  fs.writeFileSync(out, JSON.stringify([...strs].sort()))
  console.log(`파일 ${files.length}개 · 글 ${strs.size}개`)
}

async function judgeAll(input: string, out: string): Promise<void> {
  // 판의 코드는 이 파일이 놓인 저장소의 것을 쓴다 (main 판정은 main 작업 사본에 이 파일을 두고 돌린다)
  const { judge } = await import(path.join(root, 'apps/server/src/agentPolicy.ts'))
  const { criticalCard, heavyOf } = await import(path.join(root, 'apps/server/src/critical.ts'))
  const { CENTRAL_RID } = await import(path.join(root, 'packages/core/src/contract/agentChatsItems.ts'))
  const REPO = '/w/p'
  const base = { planOk: false, readable: [], claimedBy: () => undefined, repo: REPO, always: () => false }
  const app = { ...base, rid: '_app', write: 'notes', scope: { kind: 'app' } }
  const central = { ...base, rid: CENTRAL_RID, write: 'read', mode: 'edit', scope: { kind: 'all' }, appRoot: REPO }
  const up = { sandboxed: () => true, sandboxUp: () => true }
  const CTX: [string, object][] = [
    ['앱 묻기', { ...app, mode: 'ask' }],
    ['앱 편집', { ...app, mode: 'edit' }],
    ['앱 자동', { ...app, mode: 'auto' }],
    ['화면', { ...app, write: 'read', mode: 'edit' }],
    ['프로젝트 편집', { ...base, rid: 'p', write: 'notes', mode: 'edit', scope: { kind: 'project' } }],
    ['프로젝트 자동', { ...base, rid: 'p', write: 'notes', mode: 'auto', scope: { kind: 'project' } }],
    ['중앙', { ...central }],
    ['격리 프로젝트', { ...base, rid: 'p', write: 'notes', mode: 'auto', scope: { kind: 'project' }, ...up }],
    ['격리 계획', { ...base, rid: 'p', write: 'notes', mode: 'plan', scope: { kind: 'project' }, ...up }],
    ['격리 중앙', { ...central, ...up }],
  ]
  const cmds: string[] = JSON.parse(fs.readFileSync(input, 'utf8'))
  const res: Record<string, [string, number][]> = {}
  for (const cmd of cmds) {
    res[cmd] = CTX.map(([, ctx]) => {
      const v = judge(ctx, 'Bash', { command: cmd })
      if (v.kind === 'allow') return ['허락', 0]
      if (v.kind === 'deny') return ['거절', 3]
      const heavy = !!heavyOf({ tool: 'Bash', summary: v.summary, does: v.does, cmd, unread: v.key.startsWith('unread:') })
      const crit = criticalCard({ tool: 'Bash', summary: v.summary, does: v.does, once: v.once, critical: v.critical }, (ctx as { rid: string }).rid)
      return [`${v.label.split(' · ')[0]} · ${heavy ? '무거움' : '가벼움'} · ${crit ? '사용자만' : '중앙 답함'}`, heavy ? 2 : 1]
    })
  }
  fs.writeFileSync(out, JSON.stringify({ ctx: CTX.map(([n]) => n), res }))
}

/** 칸마다 견준다: 무게 순위(허락 0 < 가벼운 카드 1 < 무거운 카드 2 < 거절 3)가 오르면 무거워짐, 내리면 가벼워짐, 같은 순위에서 글만 바뀐 것도 센다 */
function diff(before: string, after: string): void {
  const A = JSON.parse(fs.readFileSync(before, 'utf8')), B = JSON.parse(fs.readFileSync(after, 'utf8'))
  const ctx: string[] = A.ctx
  const heavier: string[] = [], lighter: string[] = [], same: string[] = []
  let cells = 0
  for (const cmd of Object.keys(A.res)) {
    A.res[cmd].forEach(([t, r]: [string, number], i: number) => {
      cells++
      const [t2, r2] = B.res[cmd][i]
      const line = `${ctx[i]} | ${cmd} | ${t} → ${t2}`
      if (r2 > r) heavier.push(line); else if (r2 < r) lighter.push(line); else if (t2 !== t) same.push(line)
    })
  }
  console.log(`글 ${Object.keys(A.res).length}개 · 문맥 ${ctx.length}개 · 칸 ${cells}`)
  console.log(`무거워진 칸 ${heavier.length} · 가벼워진 칸 ${lighter.length} · 무게는 같고 카드 글이 바뀐 칸 ${same.length}`)
  for (const [name, rows] of [['가벼워짐', lighter], ['무거워짐', heavier], ['카드 글만 바뀜', same]] as const) {
    console.log(`\n## ${name}`)
    for (const l of rows) console.log(l)
  }
}

if (mode === 'corpus') corpus(a!)
else if (mode === 'judge') await judgeAll(a!, b!)
else if (mode === 'diff') diff(a!, b!)
else console.log('쓰임: corpus <출력> | judge <글 묶음> <출력> | diff <앞> <뒤>')
