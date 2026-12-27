// pnpm agent:feedback <피드백 폴더> — 에이전트 차례인 피드백 항목과 그 이유를 보이고, 그 항목을 이 에이전트가 맡는다.
// 차례 계산은 피드백 화면과 같다(packages/core/src/feedback-buckets.ts). 처리 규칙은 소개 절 docs/about/feedback/feedback-rules.md(docs/feedback/agent.md가 가리킴), 앱마다 더한 규칙은 그 앱의 AGENTS.md.
// 최근 돌려받은 까닭과 교훈(status.yaml revised의 miss · lesson)을 먼저 보인다(feedback-lessons.ts).
// 맡음 (11/8 사용자 결정 "둘 다, 맡음 표시로 나누기", 11/9 "앱도 고치자"): 정기 작업과 대화가 함께 처리하므로, 지시문에 빠져도
// 겹치지 않게 기본으로 맡는다. 받고(아래 pull) → 차례인 항목을 feedback/handoff.yaml에 이 이름으로 적고 → 그 파일만 올린다.
// 올리기가 밀리면(다른 곳이 먼저 올림) 되돌리고 다시 받아 처음부터. 다른 이름이 맡고 있는 항목은 "다른 곳이 맡음"으로 빼서 보인다
// (앱의 바로 맡기기와 같은 파일 · 같은 판단, feedbackClaims.ts). 보기만 하려면 --peek(아무것도 쓰거나 올리지 않음).
// 이름은 --me, 없으면 FEEDBACK_AGENT, 없으면 agent-<컴퓨터 이름>. 시간대는 TZ, 없고 UTC면 cloud.yaml의 timezone(앱이 적는다).
// 맡음은 세 시간 뒤 저절로 풀리고(맡은 쪽이 사라져도 묶이지 않게, 11/9), 같은 이름으로 다시 돌리면 늘어난다. 처리하지 않고 끝낼 때는 --release.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { tsxApi } from './ci/tsx-api.mjs'

const argv = process.argv.slice(2)
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? (argv.splice(i, 2)[1] ?? '') : undefined }
const bool = (name) => { const i = argv.indexOf(name); return i >= 0 && !!argv.splice(i, 1) }
const me = flag('--me') || process.env.FEEDBACK_AGENT || `agent-${os.hostname()}`
bool('--claim') // 11/8 이름: 이제 기본이라 받기만 한다
const peek = bool('--peek')
const release = bool('--release')
const arg = argv[0]
if (!arg) {
  console.error('사용법: pnpm agent:feedback <피드백 폴더 또는 개인 저장소 폴더> [--me <이름>] [--peek | --release]   (예: pnpm agent:feedback ~/.config/research-workspace/personal)\n  차례인 항목을 handoff.yaml에 이 이름으로 맡고 올린다. --me <이름>: 맡는 이름(기본 FEEDBACK_AGENT 또는 agent-<컴퓨터 이름>). --peek: 보기만. --release: 이 이름의 맡음을 모두 풀고 올린다(처리하지 않고 끝낼 때)')
  process.exit(1)
}
// 개인 저장소 맨 위나 그 안의 feedback 폴더 둘 다 받는다. pnpm은 저장소 맨 위에서 돌리므로 상대 경로는 부른 곳 기준
const given = path.resolve(process.env.INIT_CWD ?? process.cwd(), arg)
const dir = fs.existsSync(path.join(given, 'feedback', 'status.yaml')) ? path.join(given, 'feedback') : given
if (!fs.existsSync(path.join(dir, 'status.yaml'))) {
  console.error(`피드백 폴더가 아닙니다 (status.yaml 없음): ${dir}`)
  process.exit(1)
}
// 처리 기록의 시각은 앱이 도는 컴퓨터의 시간대로 적혀 있다. 클라우드(UTC)에서는 앱이 cloud.yaml에 적은 시간대를 쓴다
const cloudTz = (() => { try { return /^timezone:\s*([\w/+-]+)\s*$/m.exec(fs.readFileSync(path.join(dir, 'cloud.yaml'), 'utf8'))?.[1] } catch { return undefined } })()
if (!process.env.TZ && new Date().getTimezoneOffset() === 0 && cloudTz) process.env.TZ = cloudTz
const { tsImport } = await tsxApi()
const opts = { parentURL: import.meta.url, tsconfig: false }
const { listAllFeedback, feedbackStatusError } = await tsImport('../apps/server/src/feedback.ts', opts)
const { feedbackStatusWarnings } = await tsImport('../apps/server/src/feedbackStatusCheck.ts', opts)
const { agentTurnReasons, feedbackBucket } = await tsImport('../packages/core/src/feedback-buckets.ts', opts)
const { feedbackLessons, feedbackLessonsText } = await tsImport('../packages/core/src/feedback-lessons.ts', opts)
const { rebaseAside } = await tsImport('../apps/server/src/gitsync.ts', opts)
const { readClaims, writeClaim, claimSince, isLiveClaim, releaseClaims, CLAIM_TTL_MS, HANDOFF_FILE } = await tsImport('../apps/server/src/feedbackClaims.ts', opts)

if (new Date().getTimezoneOffset() === 0 && !process.env.TZ) console.log('⚠ 시간대가 UTC입니다. 처리 기록은 앱이 도는 컴퓨터의 시간대라, 그 시간대로 돌리세요 (예: TZ=<그 시간대> pnpm agent:feedback …). 앱에서 클라우드 처리를 한 번 껐다 켜면 cloud.yaml에 시간대가 적힙니다\n')

// git: 피드백 폴더가 든 저장소. 저장소가 아니면 맡음은 이 폴더에만 적는다
const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const tryGit = (...a) => { try { git(...a); return true } catch { return false } }
const inGit = tryGit('rev-parse', '--is-inside-work-tree')
const handoff = path.join(dir, HANDOFF_FILE)

// 받기 (12/1): 전에는 늘 git pull --rebase였다. 앱이 합치기로 받은 커밋(merge commit)이 아직 올라가지 않은 채 쌓여 있으면 rebase가 그것을 펴다가
// 이미 풀린 충돌을 다시 만나 실패했고, 저장소가 rebase 도중인 채로 남았다. 그래서:
// - 뒤처진 것이 없으면 받지 않는다 (맡음만 올리면 된다).
// - 올리지 않은 커밋에 합치기 커밋이 있으면 앱처럼 합치기로 받고, 없으면 rebase로 받는다.
// - 실패하면 그 받기를 그만두어(--abort) 저장소를 받기 전 그대로 돌려놓는다. 이미 다른 합치기 · rebase가 진행 중이면 손대지 않는다.
// 돌려주는 것: 받았으면 null, 못 받았으면 그 까닭
const busyOp = () => ['rebase-merge', 'rebase-apply', 'MERGE_HEAD'].find((f) => { try { return fs.existsSync(path.resolve(dir, git('rev-parse', '--git-path', f))) } catch { return false } })
const count = (...a) => { try { return Number(git('rev-list', '--count', ...a)) } catch { return NaN } }
// - 커밋 안 한 글은 치우지 않는다(12/22): --autostash는 그 사이에 앱이 쓴 기록을 잃을 수 있었다. 앱의 합치기와 같은 rebaseAside(gitsync.ts)를 쓰고, 받을 파일을 고치는 중이면 받지 않는다
async function pull() {
  if (busyOp()) return '저장소에 끝나지 않은 합치기 · rebase가 있습니다. 그것을 먼저 끝내거나 그만두세요(git status)'
  if (!tryGit('fetch', '-q')) return '받기(git fetch)에 실패했습니다'
  const behind = count('HEAD..@{u}')
  if (Number.isNaN(behind)) return '올릴 곳(upstream)을 찾지 못했습니다'
  if (!behind) return null
  const merges = count('--merges', '@{u}..HEAD') > 0
  if (merges ? tryGit('merge', '--no-edit', '--no-autostash', '-q', '@{u}') : await rebaseAside(git('rev-parse', '--show-toplevel'), '@{u}').then(() => true, () => false)) return null
  const restored = !busyOp() || tryGit('merge', '--abort')
  return `받기(${merges ? '합치기' : 'rebase'})가 부딪히거나 받을 파일을 고치는 중이라 그만두었습니다. ${restored ? '저장소는 받기 전 그대로입니다' : '⚠ 저장소를 되돌리지 못했습니다. git status를 보세요'}`
}

const now = Date.now()
const compute = () => {
  const all = listAllFeedback(dir)
  const turn = all.map((e) => ({ e, why: agentTurnReasons(e, now) })).filter((x) => x.why.length)
  // 다른 이름이 맡고 있는 것 (일하는 중에 온 코멘트는 맡음을 풀지 않는다, feedbackClaims.ts claimSince)
  const claims = readClaims(dir)
  const takenBy = (e) => {
    const c = claims[e.key]
    return isLiveClaim(c, claimSince(e), now) && c.machine !== me ? c : null
  }
  return { all, takenBy, mine: turn.filter((x) => !takenBy(x.e)), elsewhere: turn.filter((x) => takenBy(x.e)) }
}

if (release) {
  if (inGit) await pull()
  const n = releaseClaims(dir, null, me)
  const pushed = n > 0 && inGit && tryGit('add', '--', handoff) && tryGit('commit', '-q', '-m', `피드백 맡음 풀기: ${me} ${n}개`, '--', handoff) && tryGit('push', '-q')
  console.log(n ? `${me} 이름의 맡음 ${n}개를 풀었습니다${inGit ? (pushed ? '(올림)' : ' ⚠ 올리지 못함') : ''}.` : `${me} 이름의 맡음이 없습니다.`)
  process.exit(0)
}

let r = compute()
let claimNote = ''
if (!peek) {
  if (!inGit) {
    for (const { e } of r.mine) writeClaim(dir, e.key, me)
    if (r.mine.length) claimNote = `> ${me} 이름으로 ${r.mine.length}개를 맡았다고 handoff.yaml에 적었습니다(git 저장소가 아니라 올리지 않음).\n`
  } else {
    // 받기 → 적기 → 그 파일만 올리기. 밀리면 그 커밋을 되돌리고 다시 받아 처음부터 (세 번까지)
    let done = false
    for (let i = 0; i < 3 && !done; i++) {
      const failed = await pull()
      if (failed) { claimNote = `⚠ 맡지 못했습니다: ${failed}.\n`; break }
      r = compute()
      if (!r.mine.length) { done = true; break }
      for (const { e } of r.mine) writeClaim(dir, e.key, me)
      if (!tryGit('add', '--', handoff) || !tryGit('commit', '-q', '-m', `피드백 맡음: ${me} ${r.mine.length}개`, '--', handoff)) { claimNote = '⚠ handoff.yaml을 커밋하지 못해 맡지 못했습니다.\n'; tryGit('checkout', '--', handoff); break }
      if (tryGit('push', '-q')) { done = true; claimNote = `> ${me} 이름으로 ${r.mine.length}개를 맡고 올렸습니다(handoff.yaml). 처리 기록을 쓰기 직전에 한 번 더 돌려 차례를 보세요(맡음이 늘어남). 맡음은 ${CLAIM_TTL_MS / 3600000}시간 뒤 저절로 풀리고, 처리하지 않고 끝낼 때는 --release.\n`; break }
      tryGit('reset', '-q', 'HEAD~1'); tryGit('checkout', '--', handoff)
    }
    if (!done && !claimNote) claimNote = '⚠ 올리기가 세 번 밀려 맡지 못했습니다. 잠시 뒤 다시 돌리세요.\n'
    r = compute()
  }
}

const { all, mine, elsewhere, takenBy } = r
const broken = feedbackStatusError(dir)
if (broken) console.log(`⚠ status.yaml을 읽지 못함: ${broken}\n`)
const odd = broken ? [] : feedbackStatusWarnings(dir)
if (odd.length) console.log(`⚠ status.yaml 점검 (state를 모르는 항목은 처리 기록 없는 것으로 보임):\n${odd.map((w) => `  - ${w}`).join('\n')}\n`)
const userTurn = all.filter((e) => feedbackBucket(e, now) === '확인 필요').length
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
console.log(`# 에이전트 차례 ${mine.length} · 사용자 차례 ${userTurn} · 전체 ${all.length}${elsewhere.length ? ` · 다른 곳이 맡음 ${elsewhere.length}` : ''}${peek ? ' (보기만)' : ''}\n`)
for (const { e } of elsewhere) { const c = takenBy(e); console.log(`- 다른 곳이 맡음 (처리하지 않음): \`${e.key}\` · ${c.machine} · ${c.at}부터 · ${new Date(Date.parse(c.at) + CLAIM_TTL_MS).toISOString()}에 풀림`) }
if (elsewhere.length) console.log('')
if (claimNote) console.log(claimNote)
if (mine.length) console.log('> 처리 규칙: docs/about/feedback/feedback-rules.md (까닭 → 절: 새 항목 3 · 수정 요청 · 진행 · 고친 글 4 · 코멘트 5)\n')
// 실수에서 배우기 (10/16 실험): 최근 돌려받은 까닭과 교훈을 일 목록보다 먼저 보인다
const lessons = feedbackLessonsText(feedbackLessons(all, now))
if (lessons) console.log(lessons)
for (const { e, why } of mine) {
  console.log(`- \`${e.key}\` · ${e.kind}${e.status ? ` · 지금 ${e.status.state}` : ''}`)
  console.log(`  - ${clip(e.text.replace(/\s+/g, ' ').trim(), 160)}`)
  for (const w of why) console.log(`  - 차례인 이유: ${w}`)
}
