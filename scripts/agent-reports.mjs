// pnpm agent:reports <피드백 폴더> — 에이전트 제안(보고)과 검수 상태를 서버 없이 본다 (12/2, docs/feedback/README.md 9절).
// 계산은 앱과 같다(core plugins/proposals/reports.ts, 서버 plugins/proposals/store.ts). 앱이 돌면 MCP feedback_reports · feedback_screen을 먼저 쓴다.
//   (인자 없음)            보고 목록: 검수 칸(대기 · 올림 · 받음 · 거름), 종류, 중요도 · 긴급, 무엇
//   --queue               검수할 것 (검수 대화가 읽는 글과 같음)
//   --screen <json> --me <이름>  판정을 적는다: [{ "id", "verdict": "올림|합침|거름|보류", "reasons": ["…"], "type"?, "criterion"?, "into"?, "importance"?, "urgency"? }]
//                         앱의 검수 대화가 없는 곳(클라우드)에서 검수할 때만. 하나라도 맞지 않으면 아무것도 쓰지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { tsxApi } from './ci/tsx-api.mjs'

const argv = process.argv.slice(2)
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? (argv.splice(i, 2)[1] ?? '') : undefined }
const bool = (name) => { const i = argv.indexOf(name); return i >= 0 && !!argv.splice(i, 1) }
const screen = flag('--screen')
const me = flag('--me')
const queue = bool('--queue')
const arg = argv[0]
if (!arg) {
  console.error('사용법: pnpm agent:reports <피드백 폴더 또는 개인 저장소 폴더> [--queue | --screen <json> --me <이름>]')
  process.exit(1)
}
const given = path.resolve(process.env.INIT_CWD ?? process.cwd(), arg)
const dir = fs.existsSync(path.join(given, 'feedback')) ? path.join(given, 'feedback') : given
if (!fs.existsSync(dir)) { console.error(`폴더가 없습니다: ${dir}`); process.exit(1) }

const { tsImport } = await tsxApi()
const opts = { parentURL: import.meta.url, tsconfig: false }
const { listReports, screenReports } = await tsImport('../apps/server/src/plugins/proposals/store.ts', opts)
const { queueText } = await tsImport('../apps/server/src/plugins/proposals/screen.ts', opts)
const { levelOf } = await tsImport('../packages/core/src/plugins/proposals/reports.ts', opts)
const { ScreenItem } = await tsImport('../packages/core/src/contract/proposals.ts', opts)

if (screen !== undefined) {
  if (!me) { console.error('--screen에는 --me <이름>(검수한 쪽)이 필요합니다'); process.exit(1) }
  let items
  try { items = JSON.parse(screen) } catch (e) { console.error(`판정 JSON을 읽지 못했습니다: ${e.message}`); process.exit(1) }
  const parsed = (Array.isArray(items) ? items : [items]).map((x) => ScreenItem.safeParse(x))
  const bad = parsed.findIndex((p) => !p.success)
  if (bad >= 0) { console.error(`${bad + 1}번째 판정이 맞지 않습니다: ${parsed[bad].error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`); process.exit(1) }
  try {
    const r = screenReports(dir, me, parsed.map((p) => p.data))
    console.log(`판정 ${r.saved}건을 적었습니다 (올림 ${r.raised}건).`)
  } catch (e) { console.error(e.message); process.exit(1) }
  process.exit(0)
}

const reports = listReports(dir)
if (queue) {
  const { listAllFeedback } = await tsImport('../apps/server/src/feedback.ts', opts)
  const { feedbackBucket } = await tsImport('../packages/core/src/feedback-buckets.ts', opts)
  const now = Date.now()
  const feedback = listAllFeedback(dir).map((e) => ({ key: e.key, text: e.text.replace(/\s+/g, ' ').slice(0, 140), done: feedbackBucket(e, now) === '완료' }))
  console.log(queueText({ reports, feedback }))
  process.exit(0)
}
if (!reports.length) { console.log('보고가 없습니다.'); process.exit(0) }
const counts = {}
for (const r of reports) counts[r.state] = (counts[r.state] ?? 0) + 1
console.log(`보고 ${reports.length}건: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · ')}`)
for (const r of reports) {
  const { importance, urgency, type } = levelOf(r)
  const note = r.screen && r.state !== '대기' ? ` — 검수: ${r.screen.verdict} · ${r.screen.reasons.join(' · ')}` : r.held ? ` — 보류: ${r.screen?.reasons.join(' · ') ?? ''}` : ''
  console.log(`- ${r.id} · ${r.state} · ${r.kind} · ${type} · ${importance}/${urgency} · ${r.what}${note}`)
}
