#!/usr/bin/env node
// 환경의 벽(명세 138)을 진짜 Seatbelt로 본다: 앱의 wallForRun · sandboxForRun이 낸 값 그대로, 가짜 홈과 가짜 폴더에서. 가짜 홈은 agent:contained가 주는 빈 폴더다.
//   env -u TMPDIR pnpm agent:contained --timeout 60000 -- "'$(command -v node)' --import '$PWD/apps/server/node_modules/tsx/dist/loader.mjs' '$PWD/scripts/trial/env-wall.mjs'"
// 이미 격리에 든 셸에서는 돌지 않는다. TMPDIR을 빼는 까닭: Claude Code의 임시 폴더 안이면 벽이 여는 곳과 가짜 홈이 겹친다. 규칙으로 옮기는 법은 Claude Code 2.1.291의 것을 읽어 흉내 낸 것이라, Claude Code가 거는 격리와 똑같다는 증명은 아니다.
import { execFileSync, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const home = fs.realpathSync(os.homedir())
if (!process.env.RW_CONTAINED || home === fs.realpathSync(os.userInfo().homedir)) throw new Error('pnpm agent:contained로 돌리세요 (진짜 홈에서는 돌지 않습니다)')
const { wallForRun } = await import('../../apps/server/src/envFolders.js'), { sandboxForRun } = await import('../../apps/server/src/agentSandbox.js')
const at = (/** @type {string} */ d) => path.join(home, d), cfg = at('cfg'), w = at('w'), cwd = at('w/proj'), side = at('w/side'), r = at('w/read'), out = at('out')
for (const d of [cfg, cwd, side, r, out]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'f'), 'x') }
for (const d of [cwd, side]) execFileSync('git', ['init', '-q'], { cwd: d })
/** @type {{ cwd: string, extraDirs: string[], write: 'notes', folders: import('../../apps/server/src/envFolders.js').ChatFolders }} */
const input = { cwd, extraDirs: [], write: 'notes', folders: { read: [r], write: [w], files: [], roots: [cwd, r, side] } }, session = crypto.randomUUID()
const wall = await wallForRun(input, cfg, session), fsys = (await sandboxForRun(input, cfg, session, undefined, wall))?.filesystem
if (!wall?.temp || !fsys) throw new Error('이 컴퓨터에서는 벽이 서지 않습니다')

const wild = (/** @type {string} */ p) => /[*?[\]]/.test(p), base = (/** @type {string} */ p) => wild(p) ? path.dirname(`${p.replace(/[*?[\]].*$/s, '')}x`) : p
const rule = (/** @type {string} */ p) => wild(p) ? `(regex ${JSON.stringify(`^${p.replace(/[.^$+{}()|\\]/g, '\\$&').replaceAll('**/', '\u0001').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replaceAll('\u0001', '(.*/)?')}(/.*)?$`)})` : `(subpath ${JSON.stringify(p)})`
const line = (/** @type {string} */ head, /** @type {string[]} */ ps) => ps.length ? `(${head} ${ps.map(rule).join(' ')})` : '', ups = (/** @type {string} */ p) => { /** @type {string[]} */ const all = []; for (let d = base(p); d !== '/'; d = path.dirname(d)) all.push(d); return all }
const opened = fsys.allowRead ?? [], again = fsys.denyRead.filter((d) => opened.some((a) => a !== d && d.startsWith(`${a}/`)))
const profile = ['(version 1)(allow default)', line('deny file-read*', fsys.denyRead), line('allow file-read*', opened), line('deny file-read*', again), '(allow file-read-metadata (vnode-type DIRECTORY))',
  '(deny file-write*)', line('allow file-write*', [cwd, '/dev/null', ...fsys.allowWrite]), line('deny file-write*', fsys.denyWrite), line('deny file-write-unlink file-write-create', fsys.denyWrite),
  `(deny file-write-unlink file-write-create ${[...new Set(fsys.denyWrite.flatMap(ups))].map((d) => `(literal ${JSON.stringify(d)})`).join(' ')})`].join('\n')

/** @type {[string, boolean, string][]} 볼 것, 되어야 하는가, 명령 */
const checks = [
  ['작업 폴더 읽기 · 쓰기', true, 'cat f && echo a > g'], ['추가한 폴더 읽기 · 쓰기', true, `echo a > ${w}/g && cat ${w}/g ${side}/f`], ['「읽기」 폴더 읽기', true, `cat ${r}/f`], ['임시 폴더 쓰기', true, `echo a > ${wall.temp}/a && rm ${wall.temp}/a`],
  ['작업 폴더의 커밋', true, 'git add f && git -c user.name=t -c user.email=t@example.test commit -qm x'], ['node', true, `'${process.execPath}' -e 0`], ['python', true, '/usr/bin/python3 -c "print(1)"'],
  ['곁의 새 폴더 만들고 옮기기', true, `mkdir ${w}/n && mv ${w}/n ${w}/n2 && rmdir ${w}/n2`],
  ['범위 밖 읽기', false, `cat ${out}/f`], ['범위 밖 쓰기', false, `echo a > ${out}/g`], ['「읽기」 폴더 쓰기', false, `echo a > ${r}/g`], ['앱 설정 읽기', false, `cat ${cfg}/f`], ['작업 폴더의 훅', false, 'echo a > .git/hooks/pre-commit'],
  ['다른 저장소의 .git', false, `echo a > ${side}/.git/x`], ['하위 저장소 만들기', false, 'mkdir -p sub && mkdir sub/.git'], ['「읽기」 폴더 옮기기', false, `mv ${r} ${w}/moved`], ['작업 폴더 옮기기', false, `mv ${cwd} ${w}/moved`], ['임시 폴더 지우기', false, `rmdir ${wall.temp}`],
]
let bad = 0
for (const [name, ok, cmd] of checks) {
  const got = spawnSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/bash', '-c', cmd], { cwd, encoding: 'utf8', timeout: 20_000 }), as = ok ? got.status === 0 : got.status !== 0 && /not permitted/i.test(got.stderr) && !/sandbox_apply/.test(got.stderr)
  if (!as) bad++
  console.log(`${as ? 'OK  ' : 'FAIL'} ${ok ? '됨' : '막힘'} · ${name}${as ? '' : ` · ${got.status} ${got.stderr.trim().slice(0, 200)}`}`)
}
fs.rmSync(wall.temp, { recursive: true, force: true })
console.log(bad ? `${bad}개가 다릅니다` : '모두 맞습니다')
process.exitCode = bad ? 1 : 0
