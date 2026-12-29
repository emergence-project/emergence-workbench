// pnpm test — 검사를 모두 돌리고 끝에 모아 알린다. 앞 검사가 실패해도 뒤 검사(화면 기준·파일 이름 등)를 건너뛰지 않는다.
//   --without-server-main: 서버의 주된 시험(test:main)을 뺀다. CI의 server 작업이 나누어 돌린다 (ci.yml, 명세 159). 끝 요약에 건너뜀으로 적는다
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRunTmp } from './test-tmp.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
if (args.some((a) => a !== '--without-server-main')) { console.error(`모르는 선택: ${args.join(' ')}`); process.exit(1) }
const withoutServerMain = args.length > 0
const tests = (dir) => fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.test.mjs')).map((f) => `${dir}/${f}`)
/** @type {[name: string, cmd: string, args: string[], skip?: () => string | false][]} */
const steps = [
  ...(withoutServerMain
    // 이름을 바꿔 서버 시험이 조용히 빠지지 않게, 뺀 것도 단계로 남긴다
    ? /** @type {typeof steps} */ ([
      ['패키지 테스트 (서버 밖)', 'pnpm', ['-r', '--filter', '!@rw/server', 'run', 'test']],
      ['서버의 파일 감시 시험', 'pnpm', ['--filter', '@rw/server', 'run', 'test:watch']],
      ['서버의 주된 시험', '', [], () => 'CI의 server 작업이 나누어 돌린다'],
    ])
    : /** @type {typeof steps} */ ([['패키지 테스트', 'pnpm', ['-r', 'run', 'test']]])),
  // zsh가 없는 곳(클라우드)에서는 테스트가 모두 건너뛰어져 "tests 0"으로 통과처럼 보인다. 끝 요약에 건너뜀으로 따로 적는다
  ['원격 스크립트', 'node', ['--test', ...tests('scripts/remote')], () => !fs.existsSync('/bin/zsh') && '/bin/zsh 없음'],
  ['파일 안전', 'node', ['--test', ...tests('scripts/safety')]],
  ['규모', 'node', ['--test', ...tests('scripts/scale')]],
  ['요약 명령', 'node', ['--test', ...tests('scripts/ci')]],
  ['화면 검사 옵션', 'node', ['--test', ...tests('scripts/shots')]],
  ['시험 작업 세기', 'node', ['--test', ...tests('scripts/trial')]],
  ['TeX 검사 대상', 'node', ['scripts/ci/check-tex-coverage.mjs']],
  ['화면 기준', 'node', ['scripts/ci/check-design.mjs']],
  ['화면 문구', 'node', ['scripts/ci/check-wording.mjs']],
  // 화면 파일에 숨은 공용 부품 (12/14 할 일 94): 처음에는 수만 알리고 막지 않는다
  ['숨은 공용 부품', 'node', ['scripts/ci/check-hidden-parts.mjs']],
  ['소개와 업데이트', 'node', ['scripts/ci/check-about.mjs']],
  // 결정 기록(.agents/decisions.md)은 지금 유효한 결정만 두고, 줄의 꼴을 본다 (명세 116)
  ['결정 기록', 'node', ['scripts/ci/check-decisions.mjs']],
  // 이식 안내서(docs/ports/)와 소개 절의 짝 · 경로가 맞는지 (11/19 사용자 결정, check-ports.mjs 머리)
  ['이식 안내서', 'node', ['scripts/ci/check-ports.mjs']],
  ['실험 울타리', 'node', ['scripts/ci/check-experiments.mjs']],
  ['React hooks 규칙', 'pnpm', ['--filter', '@rw/web', 'run', 'lint']],
  ['파일 이름 대소문자', 'node', ['scripts/ci/check-case.mjs']],
  ['구조 래칫', 'node', ['scripts/ci/check-ratchet.mjs']],
]
// 스크립트 테스트(node --test)가 만드는 임시 폴더도 실행 전용 폴더 하나에 모아 끝에 지운다 (11/26)
const runTmp = startRunTmp()
const failed = []
const skipped = []
for (const [name, cmd, args, skip] of steps) {
  console.log(`\n▶ ${name}`)
  const why = skip?.()
  if (why) { console.log(`건너뜀: ${why}`); skipped.push(`${name} (${why})`); continue }
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) failed.push(name)
}
if (skipped.length) console.log(`\n건너뜀: ${skipped.join(', ')}`)
console.log(failed.length ? `\n실패: ${failed.join(', ')}` : skipped.length ? '\n나머지 검사 모두 통과' : '\n검사 모두 통과')
runTmp.stop()
process.exit(failed.length ? 1 : 0)
