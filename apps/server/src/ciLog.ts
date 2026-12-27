/**
 * 실패한 CI 기록을 한도 안으로 줄인다 (12/25 피드백 「app_checks · github_read run-log」): 끝부분만 남기면 실패한 시험 이름이 잘려 나갔다
 * (실행 하나의 --log-failed가 50만 자를 넘고, 끝에는 「실패: 패키지 테스트」 같은 요약만 남았다).
 * 실패를 알리는 줄(FAIL · not ok · ✗ · × · AssertionError · …Error · ##[error])과 그 앞뒤 몇 줄을 먼저 싣고, 남는 자리에 끝부분을 붙인다.
 * 쓰는 곳: app_checks의 log(appWorktree.ts checks, 피드백 대화에 저절로 다시 보내는 글도 이것), 중앙 github_read run-log(centralGh.ts)
 */

/** 실패를 알리는 줄. Error는 TypeError · AssertionError처럼 이름 끝에 붙은 것까지 (대소문자를 가린다: "0 errors"는 아니다). not ok 3은 CI의 node --test가 실패한 시험의 이름을 적는 줄 (12/27) */
const FAILING = /\bFAIL(?:ED)?\b|\bnot ok \d+|✗|×|✖|AssertionError|[A-Za-z]*Error\b|##\[error\]|\bERR!/u
/** 실패한 줄 앞뒤로 함께 싣는 줄 수 */
const AROUND = 3
/** 한 줄의 최대 길이 (줄인 번들 같은 긴 줄이 자리를 다 쓰지 않게) */
const LINE_MAX = 400

const clipLine = (l: string) => (l.length > LINE_MAX ? `${l.slice(0, LINE_MAX)}…` : l)

/**
 * 시간 초과로 끝난 작업을 알리는 줄 (12/26 피드백). 그런 작업은 --log-failed가 비어 있고, 까닭은 gh run view의 ANNOTATIONS에만 있다:
 *   X The job has exceeded the maximum execution time of 15m0s
 *   shots: .github#1
 */
export function timedOut(summary: string): string {
  return [...summary.matchAll(/The job has exceeded the maximum execution time of (\S+)\s*\n\s*(.+?): \.github#\d+/g)]
    .map((m) => `Timed out: ${m[2]} was stopped at its time limit (${m[1]}). GitHub stopped the job; this alone does not show that a test failed. The cause may be a slow runner, a step that hangs, or a change that made the job slower.`)
    .join('\n')
}

/**
 * 기록이 max 글자를 넘으면 실패한 줄과 앞뒤 AROUND 줄을 앞에(자리의 2/3까지), 끝부분을 뒤에 싣는다. 넘지 않으면 그대로.
 * 실패한 줄을 찾지 못하면 전처럼 끝부분만
 */
export function failedFirst(log: string, max = 12_000): string {
  if (log.length <= max) return log
  const lines = log.split('\n')
  const keep = new Set<number>()
  let hits = 0
  for (let i = 0; i < lines.length; i++) {
    if (!FAILING.test(lines[i]!)) continue
    hits++
    for (let j = Math.max(0, i - AROUND); j <= Math.min(lines.length - 1, i + AROUND); j++) keep.add(j)
  }
  if (!hits) return log.slice(-max)
  const room = Math.floor((max * 2) / 3)
  const head = `Failing lines (${hits} found, ${AROUND} lines around each; the end of the log follows):\n`
  const out: string[] = []
  let used = head.length, prev = -2
  for (const i of [...keep].sort((a, b) => a - b)) {
    const l = `${i !== prev + 1 && out.length ? '…\n' : ''}${clipLine(lines[i]!)}\n`
    if (used + l.length > room) { out.push('… (more failing lines cut)\n'); used += 27; break }
    out.push(l)
    used += l.length
    prev = i
  }
  const tailHead = '\nEnd of the log:\n'
  const rest = Math.max(0, max - used - tailHead.length)
  return `${head}${out.join('')}${tailHead}${log.slice(-rest)}`
}

/** 실패한 실행 하나의 까닭: 시간 초과로 끝난 작업의 줄을 앞에, 실패한 단계의 기록을 뒤에 싣는다 */
export async function failedRun(gh: (args: string[]) => Promise<string>, run: string): Promise<string> {
  const [log, summary] = await Promise.all([
    gh(['run', 'view', run, '--log-failed']).catch((e: Error) => e.message),
    gh(['run', 'view', run]).catch(() => ''),
  ])
  return [timedOut(summary), failedFirst(log)].filter(Boolean).join('\n\n')
}
