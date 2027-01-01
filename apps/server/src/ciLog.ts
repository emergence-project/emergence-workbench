/**
 * 실패한 CI 기록을 한도 안으로 줄인다 (12/25 피드백 「app_checks · github_read run-log」): 끝부분만 남기면 실패한 시험 이름이 잘려 나갔다
 * (실행 하나의 --log-failed가 50만 자를 넘고, 끝에는 「실패: 패키지 테스트」 같은 요약만 남았다).
 * 실패의 이름(FAIL · × · ✖ · ✗ · not ok로 시작하는 줄)을 모두 먼저, 실패마다 오류 몇 줄을 다음에, 끝부분을 뒤에 싣는다 (12/28 피드백:
 * …Error가 든 줄을 앞에서부터 실으니 통과한 시험이 일부러 낸 stderr가 자리를 다 썼다).
 * 이름이 없는 단계(형식 검사 등)는 전처럼 실패를 알리는 줄과 그 앞뒤 몇 줄을 싣는다.
 * 쓰는 곳: app_checks의 log(appWorktree.ts checks, 피드백 대화에 저절로 다시 보내는 글도 이것), 중앙 github_read run-log(centralGh.ts), 올리기 전 검사(appLocalChecks.ts)
 */

/** 실패를 알리는 줄. Error는 TypeError · AssertionError처럼 이름 끝에 붙은 것까지 (대소문자를 가린다: "0 errors"는 아니다). not ok 3은 CI의 node --test가 실패한 시험의 이름을 적는 줄 (12/27) */
const FAILING = /\bFAIL(?:ED)?\b|\bnot ok \d+|✗|×|✖|AssertionError|[A-Za-z]*Error\b|##\[error\]|\bERR!/u
/** 실패한 줄 앞뒤로 함께 싣는 줄 수 */
const AROUND = 3
/** 한 줄의 최대 길이 (줄인 번들 같은 긴 줄이 자리를 다 쓰지 않게) */
const LINE_MAX = 400

/** 실패의 이름을 적는 줄: vitest(FAIL · ×), node --test(not ok 3 · ✖), 검사 스크립트(✗). 줄 처음에 있을 때만 */
const NAMED = /^\s*(?:FAIL|×|✖|✗|not ok \d+)\s+\S/u
/** 이름처럼 보이지만 아닌 줄: node의 「✖ failing tests:」 머리와 pnpm이 명령의 실패를 알리는 줄 */
const NOT_NAMED = /^\s*(?:✖ failing tests:|× "pnpm )/u
/** 실패 하나의 오류가 끝나는 줄: 통과한 시험, 다음 묶음의 가로줄, 시험 파일의 머리 */
const DETAIL_END = /^\s*(?:✓|↓|ok \d+|⎯{3}|\.\.\.\s*$|❯ .*\(\d+ tests?\b)/u
/** 오류에서 뺄 줄: 빈 줄과 node --test의 까닭 없는 칸 */
const DETAIL_SKIP = /^\s*(?:$|---\s*$|duration_ms:|type:)/u
/** 실패마다 싣는 오류의 줄 수 */
const DETAIL_LINES = 8
/** vitest가 코드 조각 뒤에 적는 원래 오류(cause)의 줄: 위의 줄 수를 넘어도 싣는다 */
const CAUSE = /^\s*Caused by: /u
/** 터미널의 색 글자 */
// eslint-disable-next-line no-control-regex
const COLOR = /\u001b\[[\d;]*m/g

const clipLine = (l: string) => (l.length > LINE_MAX ? `${l.slice(0, LINE_MAX)}…` : l)

interface LogLine { /** 작업과 단계 (gh가 줄 앞에 적는 것) */ step: string; /** pnpm -r의 꾸러미: 나란히 돌아 줄이 섞인다 */ pkg: string; text: string }

/** 줄 앞의 「작업 · 단계 · 시각」과 「apps/server test:」를 떼어 낸다 */
function parse(raw: string): LogLine {
  const line = raw.replace(COLOR, '')
  const gh = /^([^\t]*\t[^\t]*)\t\uFEFF?(?:\d{4}-\d\d-\d\dT[\d:.]+Z ?)?/.exec(line)
  const rest = gh ? line.slice(gh[0].length) : line
  const pkg = /^((?:apps|packages)\/[\w.-]+) [\w:-]+: ?/.exec(rest)
  return { step: gh?.[1] ?? '', pkg: pkg?.[1] ?? '', text: pkg ? rest.slice(pkg[0].length) : rest }
}

interface Failure { name: string; detail: string[] }

/** 이름이 있는 실패를 기록의 차례로 모은다. 같은 실패가 두 번 적힌 것은 하나로 센다 */
function failures(lines: LogLine[]): { found: Failure[]; steps: Set<string> } {
  const all = lines.flatMap((l, at) => (NAMED.test(l.text) && !NOT_NAMED.test(l.text)
    ? [{ ...l, at, name: l.text.trim().replace(/\s+/g, ' ').replace(/ \(?\d+(?:\.\d+)?m?s\)?$/, '') }] : []))
  // vitest는 도는 동안 「× 이름」을, 끝에 「FAIL 파일 > 묶음 > 이름」을 적는다: 뒤의 것이 있으면 앞의 것은 뺀다
  const leaf = (l: LogLine, name: string) => `${l.step}\n${l.pkg}\n${name}`
  const summed = new Set(all.flatMap((f) => {
    if (!f.name.startsWith('FAIL ')) return []
    const parts = f.name.split(' > ')
    return parts.slice(1).map((_, i) => leaf(f, parts.slice(i + 1).join(' > ')))
  }))
  const byName = new Map<string, Failure>()
  for (const f of all) {
    if (f.name.startsWith('× ') && summed.has(leaf(f, f.name.slice(2)))) continue
    const name = f.pkg ? `${f.pkg}: ${f.name}` : f.name
    const key = `${f.step}\n${name}`
    const known = byName.get(key)
    if (known?.detail.length) continue
    const detail: string[] = []
    for (let i = f.at + 1; i < lines.length && i <= f.at + 200; i++) {
      const l = lines[i]!
      if (l.step !== f.step) break
      if (l.pkg !== f.pkg) continue
      if (NAMED.test(l.text) || DETAIL_END.test(l.text)) break
      if (CAUSE.test(l.text) || (detail.length < DETAIL_LINES && !DETAIL_SKIP.test(l.text))) detail.push(clipLine(l.text.trimEnd()))
    }
    byName.set(key, { name, detail })
  }
  return { found: [...byName.values()], steps: new Set(all.map((f) => f.step)) }
}

/** 실패의 이름을 모두 적고, 남는 자리를 실패마다 고르게 나눠 오류를 싣는다. 싣지 못한 것은 수를 적는다 */
function namedPart(found: Failure[], room: number): string {
  const NOTE = 60
  let out = `Failures (${found.length}):\n`
  let shown = 0
  for (const f of found) {
    const l = `${clipLine(f.name)}\n`
    if (out.length + l.length > room - NOTE) break
    out += l
    shown++
  }
  if (shown < found.length) return `${out}… (${found.length - shown} more failures not shown)\n`
  const withDetail = found.filter((f) => f.detail.length)
  if (!withDetail.length) return out
  out += '\nErrors:\n'
  let left = withDetail.length
  for (const f of withDetail) {
    const share = Math.max(300, Math.floor((room - NOTE - out.length) / left))
    let block = `${clipLine(f.name)}\n`
    const first = block.length
    for (const d of f.detail) {
      if (block.length + d.length + 3 > share) break
      block += `  ${d}\n`
    }
    // 첫 오류 줄이 몫보다 길면 그 줄을 잘라서라도 싣는다
    if (block.length === first && share > first + 40) block += `  ${f.detail[0]!.slice(0, share - first - 4)}…\n`
    if (block.length === first || out.length + block.length > room - NOTE) break
    out += block
    left--
  }
  return left ? `${out}… (errors of ${left} more failures not shown)\n` : out
}

/** 실패를 알리는 줄과 앞뒤 AROUND 줄. 없으면 빈 글 */
function linesPart(lines: string[], room: number): string {
  const keep = new Set<number>()
  let hits = 0
  for (let i = 0; i < lines.length; i++) {
    if (!FAILING.test(lines[i]!)) continue
    hits++
    for (let j = Math.max(0, i - AROUND); j <= Math.min(lines.length - 1, i + AROUND); j++) keep.add(j)
  }
  if (!hits) return ''
  let out = `Failing lines (${hits} found, ${AROUND} lines around each; the end of the log follows):\n`
  const first = out.length
  let prev = -2
  for (const i of [...keep].sort((a, b) => a - b)) {
    const l = `${i !== prev + 1 && out.length > first ? '…\n' : ''}${clipLine(lines[i]!)}\n`
    if (out.length + l.length > room) { out += '… (more failing lines cut)\n'; break }
    out += l
    prev = i
  }
  return out
}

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
 * 기록이 max 글자를 넘으면 실패의 이름과 오류를 앞에(자리의 2/3까지), 끝부분을 뒤에(1/6까지) 싣는다. 넘지 않으면 그대로.
 * 이름이 없는 단계는 실패를 알리는 줄과 앞뒤 몇 줄을 싣고, 그것도 없으면 끝부분만 싣는다
 */
export function failedFirst(log: string, max = 12_000): string {
  if (log.length <= max) return log
  const raw = log.split('\n')
  const lines = raw.map(parse)
  const { found, steps } = failures(lines)
  const room = Math.floor((max * 2) / 3)
  const tailHead = '\nEnd of the log:\n'
  if (!found.length) {
    const head = linesPart(raw, room)
    return head ? `${head}${tailHead}${log.slice(-Math.max(1, max - head.length - tailHead.length))}` : log.slice(-max)
  }
  // 다른 단계가 이름 없이 떨어졌으면(형식 검사 등) 그 줄도 자리를 받는다
  const others = linesPart(raw.filter((_, i) => lines[i]!.step && !steps.has(lines[i]!.step)), Math.floor(room / 3))
  const head = `${namedPart(found, room - others.length)}${others && `\nOther steps. ${others}`}`
  return `${head}${tailHead}${log.slice(-Math.floor(max / 6))}`
}

/** 실패한 실행 하나의 까닭: 시간 초과로 끝난 작업의 줄을 앞에, 실패한 단계의 기록을 뒤에 싣는다 */
export async function failedRun(gh: (args: string[]) => Promise<string>, run: string): Promise<string> {
  const [log, summary] = await Promise.all([
    gh(['run', 'view', run, '--log-failed']).catch((e: Error) => e.message),
    gh(['run', 'view', run]).catch(() => ''),
  ])
  return [timedOut(summary), failedFirst(log)].filter(Boolean).join('\n\n')
}
