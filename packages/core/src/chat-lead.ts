/**
 * 명령 앞의 말 떼기 (chat-auto.ts 에서 나눴다, 명세 57: 파일 크기 한도). 환경 변수 · 앞말 · 셸 묶음 말과 꾸러미 도구(npx · uv run …)를 뗀다.
 */
import { words } from './chat-shell.js'

/**
 * 명령 앞의 말을 떼어 낸다: 환경 변수(A=1 cmd), 시간 재기 · env 같은 앞말, 셸의 묶음 말(then · do · ( · { · !).
 * 묶음 말을 떼지 않으면 `for f in a; do rm $f; done`의 rm이 「실행」으로만 보인다. for <이름> in <낱말> · fi · done은 돌리는 것이 없어 빈 것으로.
 * env = 다른 프로그램을 돌리게 할 수 있는 환경 변수가 붙었는지 (GIT_PAGER=… · LESSOPEN=… · PATH=…). 글 모양 변수만 그대로 둔다
 */
/** pkg = false: 꾸러미 도구를 떼지 않는다 (명세 57 전의 읽기. 두 읽기 가운데 무거운 쪽을 쓰는 곳에서) */
export function leading(all: string[], pkg0 = true): { rest: string[]; env: boolean; wrap?: string[]; odd?: string } {
  let w = all
  let env = false
  // 꾸러미 도구(npx · pnpm exec · uv run …)를 떼었으면 그 도구와 옵션의 낱말 (맨 바깥 것)
  let wrap: string[] | undefined
  // 꾸러미 도구에 표에 없는 옵션이 와서 떼지 못했으면 그 옵션 (받는 쪽이 읽지 못한 명령으로 본다)
  let odd: string | undefined
  for (;;) {
    const pkg = pkg0 && w.length > 1 ? packageRun(w) : undefined
    if (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]!)) {
      if (!/^(LC_[A-Z]+|LANG|LANGUAGE|TZ|NO_COLOR|FORCE_COLOR|CLICOLOR|CLICOLOR_FORCE|COLUMNS|LINES|TERM)=/.test(w[0]!)) env = true
      w = w.slice(1)
    }
    // 앞말은 경로로 적어도(/usr/bin/time), 옵션이 붙어도(command -p · nohup -- · nice -10 · exec -a 이름) 뗀다 (11/25 검토)
    // zsh의 앞말 noglob · nocorrect · - 도 뒤의 명령을 그대로 돌린다
    else if (w.length > 1 && w[0] === '-') w = w.slice(1)
    else if (w.length && /^(time|nice|nohup|command|builtin|exec|noglob|nocorrect)$/.test(w[0]!.split('/').pop()!)) {
      const lookup = w[0]!.split('/').pop() === 'command' && /^-[vV]+$/.test(w[1] ?? '')
      w = w.slice(1)
      // command -v 이름 은 찾아보기만 한다
      if (lookup) return { rest: ['type', ...w.slice(1)], env, wrap, odd }
      while (w.length > 1 && w[0]!.startsWith('-')) w = w.slice(/^-[na]$/.test(w[0]!) && w.length > 2 ? 2 : 1)
    }
    // 함수 정의의 머리(f() { … } · function f { … })를 뗀다: 몸의 명령을 본다
    else if (w.length > 1 && /^[A-Za-z_][\w-]*\(\)$/.test(w[0]!)) w = w.slice(1)
    else if (w.length > 2 && w[1] === '()' && /^[A-Za-z_][\w-]*$/.test(w[0]!)) w = w.slice(2)
    else if (w.length > 2 && w[0] === 'function' && /^[A-Za-z_][\w-]*(\(\))?$/.test(w[1]!)) w = w.slice(w[2] === '()' ? 3 : 2)
    // timeout 5 rm x · nice -n 5 rm x · caffeinate -i rm x · stdbuf -oL rm x: 옵션과 시간 값을 건너뛰고 뒤의 명령을 본다
    else if (w.length > 1 && /^(timeout|gtimeout|caffeinate|stdbuf)$/.test(w[0]!.split('/').pop()!)) {
      const timed = /timeout$/.test(w[0]!)
      w = w.slice(1)
      while (w.length && w[0]!.startsWith('-')) w = w.slice(/^-[kstw]$/.test(w[0]!) ? 2 : 1)
      if (timed && w.length && /^\d+(\.\d+)?[smhd]?$/.test(w[0]!)) w = w.slice(1)
    }
    else if (w.length > 1 && /^-n$/.test(w[0]!) && /^-?\d+$/.test(w[1]!)) w = w.slice(2)
    // 꾸러미 도구가 돌리는 안쪽 명령 (명세 57): 도구와 그 옵션을 떼고 안쪽을 본다. 도구 자체도 무엇인가를 돌리므로 부르는 쪽은 「실행」보다 가볍게 보지 않는다 (wrap)
    else if (pkg && 'odd' in pkg) { odd = pkg.odd; break }
    else if (pkg) { wrap ??= w.slice(0, pkg.at); w = pkg.rest }
    else if (w.length > 1 && w[0]!.split('/').pop() === 'env') {
      // 옵션을 자리로 건너뛴다 (하나 뗄 때마다 낱말을 통째로 베끼면 옵션 수의 제곱만큼 걸린다)
      let at = 1
      let splits = 0
      while (at < w.length && w[at]!.startsWith('-')) {
        // env -S'rm -rf x' · -S 'rm -rf x': 그 글을 낱말로 쪼개 돌린다 (몇 번까지만). 쪼갠 것이 다시 옵션이면 계속 뗀다: env -S -- git push
        const split = splits < 8 ? /^(?:-[a-zA-Z]*S|--split-string=?)(.*)$/s.exec(w[at]!) : null
        if (split) { splits++; w = [...words(split[1] || (w[at + 1] ?? '')), ...w.slice(at + (split[1] ? 1 : 2))]; at = 0; continue }
        at += /^-[uCP]$/.test(w[at]!) ? 2 : 1
      }
      w = w.slice(at)
    }
    // repeat 3 명령 · =rm (zsh: 그 프로그램의 경로) · 이름 없는 함수 () { … } · case 값 in 무늬) 명령
    else if (w.length > 2 && w[0] === 'repeat') w = w.slice(2)
    else if (w.length && /^=[A-Za-z_][\w.-]*$/.test(w[0]!)) w = [w[0]!.slice(1), ...w.slice(1)]
    else if (w.length > 1 && w[0] === '()') w = w.slice(1)
    else if (w.length > 3 && w[0] === 'case' && w[2] === 'in') w = w.slice(3)
    else if (w.length > 1 && /^\(?[^()\s]*\)$/.test(w[0]!)) w = w.slice(1)
    else if (w.length > 2 && w[1] === ')') w = w.slice(2)
    else if (w.length && /^(if|then|else|elif|do|while|until|always|coproc|!|\{|\()$/.test(w[0]!)) w = w.slice(1)
    else if (w.length && /^[({]+[^({]/.test(w[0]!)) w = [w[0]!.replace(/^[({]+/, ''), ...w.slice(1)]
    else break
  }
  if (w.length && /^(fi|done|esac|\}|\))$/.test(w[0]!)) return { rest: [], env, wrap, odd }
  // 머리만 있는 것: f() · function f · case 값 in
  if ((w.length === 1 && /^[A-Za-z_][\w-]*\(\)$/.test(w[0]!)) || (w[0] === 'function' && w.length <= 3) || (w[0] === 'case' && w[2] === 'in' && w.length === 3)) return { rest: [], env, wrap, odd }
  if (w[0] === 'for' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(w[1] ?? '') && (w.length === 2 || w[2] === 'in')) return { rest: [], env, wrap, odd }
  // 묶음을 닫는 ) 는 떼어 낸다: (cd x && ls) 의 ls)
  while (w.length > 1 && /^[)}]+$/.test(w[w.length - 1]!)) w = w.slice(0, -1)
  // 짝이 없는 닫는 괄호만: 낱말 안에서 짝이 맞는 것(sh -c 'echo $(rm x)' 의 끝)은 그 낱말의 글이다
  const last = w[w.length - 1] ?? ''
  const extra = Math.min(last.split(')').length - last.split('(').length, /\)*$/.exec(last)![0].length)
  if (w.length && extra > 0 && extra < last.length) w = [...w.slice(0, -1), last.slice(0, -extra)]
  return { rest: w, env, wrap, odd }
}

/**
 * 꾸러미 도구의 옵션 (도구마다): value = 값을 따로 받는 것, flag = 값을 받지 않는 것. 둘 다 아닌 옵션을 만나면 어디까지가 도구의 옵션인지 모르니
 * 벗기지 않고 그 옵션을 「모르는 옵션」으로 둔다(odd): 판정은 도구 그대로, 읽지 못한 명령으로 묻는다 (명세 57 검토: 값을 받지 않는 옵션을 값으로 건너뛰면 안쪽 프로그램이 값으로 먹힌다)
 */
const NPM_VALUE = /^(-p|--package|-w|--workspace|--prefix|--registry|--userconfig|--globalconfig|--cache|--loglevel|--node-options|--script-shell|--include|--omit)$/
const NPM_FLAG = /^(-y|--yes|--no|-q|--quiet|-s|--silent|-d|-dd|-ddd|--verbose|--workspaces|-ws|--include-workspace-root|--no-color|--offline|--prefer-offline|--prefer-online|--ignore-scripts|--foreground-scripts|-g|--global|--no-install|--ignore-existing)$/
const PNPM_VALUE = /^(--package|-C|--dir|--filter|-F|--filter-prod|--workspace-concurrency|--reporter|--loglevel|--store-dir|--virtual-store-dir|--resume-from|--use-node-version|--changed-files-ignore-pattern|--test-pattern|--package-import-method)$/
const PNPM_FLAG = /^(-r|--recursive|-w|--workspace-root|--parallel|--no-bail|--bail|--sort|--no-sort|--reverse|--silent|-s|--stream|--aggregate-output|--color|--no-color|--fail-if-no-match|--include-workspace-root|--frozen-lockfile|--prefer-offline|--offline|--shamefully-hoist|--use-stderr|--if-present|--ignore-workspace|--report-summary)$/
const YARN_VALUE = /^(--cwd)$/
const YARN_FLAG = /^(--silent|-s|--verbose|--offline|--prefer-offline|--no-progress|--non-interactive)$/
const UV_VALUE = /^(--with|--with-editable|--with-requirements|-p|--python|--directory|--project|--env-file|--extra|--group|--only-group|--no-group|--index|--default-index|-i|--index-url|--extra-index-url|-f|--find-links|--from|--package|--cache-dir|--color|--config-file|--index-strategy|--resolution|--prerelease|--exclude-newer|--python-preference|--link-mode|-P|--upgrade-package|--refresh-package|--reinstall-package|--no-build-package|--no-binary-package|--all-groups-except)$/
const UV_FLAG = /^(-q|--quiet|-v|--verbose|-n|--no-cache|--offline|--frozen|--locked|--no-sync|--isolated|--no-project|--all-extras|--no-dev|--dev|--only-dev|--active|--no-env-file|--no-config|--native-tls|--no-progress|--refresh|-U|--upgrade|--exact|--inexact|--all-packages|--script|--no-editable|--compile-bytecode|--preview|--managed-python|--no-managed-python|--all-groups|--no-default-groups|--reinstall|--no-build|--no-binary|--no-build-isolation|--no-group-defaults)$/
const CONDA_VALUE = /^(-n|--name|-p|--prefix|--cwd)$/
const CONDA_FLAG = /^(-q|--quiet|-v|--verbose|--no-capture-output|--live-stream|--debug-wrapper-scripts|--dev|--json)$/
const BUN_VALUE = /^(-p|--package|--cwd|--bun-version|--config|-c)$/
const BUN_FLAG = /^(-b|--bun|--silent|--verbose|--no-install|--prefer-offline|--revision|--version)$/

type ToolOpts = { value: RegExp; flag: RegExp }
const TOOL_OPTS: Record<string, ToolOpts> = {
  npx: { value: NPM_VALUE, flag: NPM_FLAG }, npm: { value: NPM_VALUE, flag: NPM_FLAG },
  pnpm: { value: PNPM_VALUE, flag: PNPM_FLAG }, yarn: { value: YARN_VALUE, flag: YARN_FLAG },
  uv: { value: UV_VALUE, flag: UV_FLAG }, uvx: { value: UV_VALUE, flag: UV_FLAG },
  conda: { value: CONDA_VALUE, flag: CONDA_FLAG }, bun: { value: BUN_VALUE, flag: BUN_FLAG }, bunx: { value: BUN_VALUE, flag: BUN_FLAG },
}
/** 꾸러미 도구의 하위 명령: 그 뒤가 안쪽 명령이다 */
const TOOL_SUB: Record<string, RegExp> = { npm: /^(exec|x)$/, pnpm: /^(exec|dlx)$/, yarn: /^exec$/, uv: /^run$/, conda: /^run$/, bun: /^x$/ }

/**
 * 꾸러미 도구가 돌리는 안쪽 명령 (명세 57): npx · npm exec · npm x · pnpm exec · pnpm dlx · yarn exec · uv run · uvx · conda run · bun x · bunx.
 * 하위 명령 앞뒤의 도구 옵션(도구마다 표로)과 -- 는 건너뛴다. 셸로 돌리는 꼴(npx -c '…' · npm exec --call '…' · pnpm -c/--shell-mode, 묶어 쓴 -rc 도)은 sh -c 로 본다.
 * 표에 없는 옵션이 오면 { odd }: 벗기지 않는다(받는 쪽이 읽지 못한 명령으로 본다). 안쪽이 없으면(npx --version) undefined.
 * pnpm run · pnpm <스크립트> · yarn <스크립트> · bun run 은 넣지 않는다(스크립트를 찾는다, 명세 43 추정)
 */
export function packageRun(w: string[]): { rest: string[]; at: number } | { odd: string } | undefined {
  const prog = w[0]!.split('/').pop()!
  // 보통 객체의 열쇠로 찾으면 constructor · toString 같은 이름이 Object.prototype 의 것을 집는다 (넷째 검토)
  const opts = Object.hasOwn(TOOL_OPTS, prog) ? TOOL_OPTS[prog] : undefined
  if (!opts) return undefined
  let shell = false
  // 옵션 하나를 건너뛴다: 몇 칸인지, 셸 글을 받는지. 표에 없으면 null
  const skip = (j: number): number | 'call' | null => {
    const opt = w[j]!
    if (/^(npx|npm)$/.test(prog) && (/^(-c|--call)$/.test(opt) || /^-[a-z]+c$/.test(opt))) return 'call'
    if (prog === 'pnpm' && (opt === '--shell-mode' || /^-[a-z]*c[a-z]*$/.test(opt))) { shell = true; return 1 }
    // 설정 한 칸(--config.x=y)과, 값을 받지 않는 옵션만 묶은 것(pnpm -rw)
    if (/^(npm|npx|pnpm)$/.test(prog) && /^--config\.[\w.-]+=/.test(opt)) return 1
    if (prog === 'pnpm' && /^-[rws]{2,}$/.test(opt)) return 1
    if (opt.includes('=') && /^--/.test(opt) && (opts.value.test(opt.split('=')[0]!) || opts.flag.test(opt.split('=')[0]!))) return 1
    // npm exec 의 -p 는 npx 와 달리 --parseable 일 수 있다: 어느 쪽인지 모르니 모르는 옵션으로 (셋째 검토)
    if (prog === 'npm' && opt === '-p') return null
    if (opts.value.test(opt)) return 2
    // nopt(npm · pnpm)는 값을 받지 않는 옵션 뒤의 true · false 를 그 값으로 먹는다: npm exec --yes true rm … 의 true 는 프로그램이 아니다
    if (opts.flag.test(opt)) return /^(npm|npx|pnpm)$/.test(prog) && /^(true|false)$/.test(w[j + 1] ?? '') ? 2 : 1
    return null
  }
  let at = 1
  const sub = Object.hasOwn(TOOL_SUB, prog) ? TOOL_SUB[prog] : undefined
  if (sub) {
    while (at < w.length && w[at]!.startsWith('-') && w[at] !== '--') {
      const n = skip(at)
      // 모르는 옵션: 뒤에 하위 명령(exec …)이 오면 안쪽을 가릴 수 있으니 odd, 아니면 꾸러미 도구의 다른 일(pnpm test …)이라 떼지 않는다
      if (n === null || n === 'call') return w.slice(at + 1).some((x) => sub.test(x)) ? { odd: w[at]! } : undefined
      at += n
    }
    if (!sub.test(w[at] ?? '')) return undefined
    at++
  }
  while (at < w.length && w[at]!.startsWith('-')) {
    const opt = w[at]!
    if (opt === '--') { at++; break }
    // npm/npx --call=… 의 값이 명령 글
    if (/^(npx|npm)$/.test(prog) && opt.startsWith('--call=')) return { rest: ['sh', '-c', opt.slice('--call='.length)], at }
    // uv run -m <모듈>: python -m 으로 돌린다
    if (prog === 'uv' && opt === '-m') return { rest: ['python', ...w.slice(at)], at }
    const n = skip(at)
    if (n === 'call') return w[at + 1] ? { rest: ['sh', '-c', w[at + 1]!], at } : undefined
    if (n === null) return { odd: opt }
    at += n
  }
  const rest = w.slice(at)
  if (!rest.length) return undefined
  return { rest: shell ? ['sh', '-c', rest.join(' ')] : rest, at }
}
