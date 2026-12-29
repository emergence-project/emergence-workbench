/**
 * 도는 앱의 폴더(앱 폴더)의 작업 트리 · 체크아웃한 브랜치를 바꾸는 git (12/1 중앙 판정 점검).
 * 중앙의 안내문은 이런 명령이 「막힌다」고 적었는데 판정은 우회(사용자가 허락하면 실행)로 물었다: 허락하면 실사용 앱의 파일이 바뀐다.
 * 판정을 안내문에 맞춘다: 그 git 이 앱 폴더에서 돌면(중앙이 어느 폴더에 있든: git -C <앱 폴더> · cd <앱 폴더> && …) 허락으로도 풀지 않는다.
 * 여기(core)는 글만 읽는다: 그런 git 과 그 git 이 도는 폴더(-C · --git-dir · --work-tree), 줄 안의 cd 를 찾아 주고,
 * 어느 폴더가 앱 폴더인지는 서버가 본다(agentAppTree.ts). 하위 명령 목록(TREE_GIT)은 안내문(centralGuide.ts)과 판정이 함께 쓴다.
 * 찾는 일은 「허락해도 막는」 판정(chat-bypass.ts)의 읽기를 그대로 쓴다: 감싼 글(sh -c · eval · xargs · find -exec) · 묶음 · 치환 · 값을 넣은 변수도 같은 눈으로 본다.
 * 그 읽기가 git · gh · cd 를 만날 때마다 여기의 note… 를 부르고, 찾는 입구는 chat-bypass.ts 의 treeGits 다
 */

/** 작업 트리의 파일이나 체크아웃한 브랜치(HEAD)를 바꾸는 git 하위 명령 */
export const TREE_GIT: readonly string[] = [
  'checkout', 'switch', 'merge', 'rebase', 'pull', 'stash', 'restore', 'reset', 'clean',
  'cherry-pick', 'revert', 'am', 'apply', 'rm', 'mv', 'bisect', 'read-tree', 'checkout-index', 'sparse-checkout', 'submodule', 'update-ref', 'symbolic-ref',
]
/** 같은 일을 하는 gh: PR 브랜치로 옮기기, 이 폴더의 브랜치를 원격에 맞추기, 합친 뒤 브랜치를 지우며 옮기기 */
export const TREE_GH: readonly string[] = ['pr checkout', 'repo sync', 'pr merge --delete-branch']

export interface TreeGit {
  /** 무엇이었나 (하위 명령, gh 는 `gh pr checkout` 꼴) */
  sub: string
  /** -C 값들 (적힌 차례: 앞의 것에서 이어 간다) */
  at: string[]
  /** --git-dir · --work-tree 값 */
  also: string[]
  /** 어느 폴더에서 도는지 글로 알 수 없다 (변수 · 치환 · 무늬가 든 폴더, 작업 트리 · 별명을 바꾸는 -c, 변수로 적은 하위 명령) */
  unknown: boolean
}
export interface TreeSeen {
  gits: TreeGit[]
  /** 줄 안의 cd 가 가는 곳 (글자 그대로 적은 것만. 차례는 따지지 않는다) */
  cds: string[]
  /** 지금 폴더를 글로 알 수 없다: cd - · pushd · popd · 변수로 적은 cd · CDPATH 로 찾을 수 있는 이름 · env -C · GIT_DIR 류 · find -execdir */
  lost: boolean
}

let seen: { gits: Map<string, TreeGit>; cds: Set<string>; lost: boolean } | undefined
export const treeWatching = (): boolean => !!seen
export const noteLost = (): void => { if (seen) seen.lost = true }
/** 이미 읽은 낱말을 다시 읽지 않을 때 부른다: 한도가 찼으면 다시 적을 때처럼 「모른다」로 둔다 */
export const noteAgain = (): void => { if (seen && (seen.cds.size >= CDS_MAX || seen.gits.size >= GITS_MAX)) seen.lost = true }

const positional = (a: string[]) => a.filter((x) => !x.startsWith('-'))
/** 글자 그대로 적은 폴더: 변수 · 치환 · 무늬 · 중괄호 · ~다른사람 이 없다 (작은따옴표 안의 $ 를 가린 글자도 아니다) */
const literalDir = (x: string) => x !== '' && !/[$`*?[\]{}()\uE000-\uE003]|SUBST/.test(x) && !/^~[^/]/.test(x)
/** 읽기만 하는 꼴: 그대로 둔다 (git stash list · git submodule status …) */
const READS: Record<string, RegExp> = { stash: /^(list|show)$/, submodule: /^(status|summary)$/, 'sparse-checkout': /^list$/, bisect: /^(log|view|visualize)$/ }
/**
 * 옵션으로 읽기만 하게 되는 꼴 (독립 검토: 정당한 미리 보기 · 검사가 막혔다). 그 옵션이 있고, 나머지 낱말이 모두 여기 적은 것(값을 따로 받지 않는 옵션)이거나
 * 옵션이 아닌 낱말일 때만이다: 모르는 옵션이 값으로 그 낱말을 삼킬 수 있다 (git clean -f -e -n 의 -n 은 -e 의 값이다. git apply --check --apply 는 적용한다)
 */
const DRY: Record<string, [RegExp, RegExp]> = {
  clean: [/^(-[a-zA-Z]*n[a-zA-Z]*|--dry-run)$/, /^(-[nfdxXq]+|--dry-run|--force|--quiet)$/],
  apply: [/^--(check|stat|numstat|summary)$/, /^(--(check|stat|numstat|summary|verbose|reverse|index|cached)|-v|-R|-p\d+)$/],
  rm: [/^(-[a-zA-Z]*n[a-zA-Z]*|--dry-run)$/, /^(-[nrfq]+|--dry-run|--cached|--force|--quiet|--ignore-unmatch)$/],
  mv: [/^(-[a-zA-Z]*n[a-zA-Z]*|--dry-run)$/, /^(-[nfkv]+|--dry-run|--force|--verbose)$/],
  pull: [/^--dry-run$/, /^(--dry-run|-v|--verbose|-q|--quiet|--ff-only|--ff|--no-ff|--rebase|--no-rebase|--tags|--no-tags|--prune|--all)$/],
}
function readsOnly(sub: string, rest: string[]): boolean {
  // 도움말(그 낱말 하나뿐일 때), 지금 패치 보기
  if (rest.length === 1 && (/^(-h|--help)$/.test(rest[0]!) || ((sub === 'rebase' || sub === 'am') && /^--show-current-patch(=(diff|raw))?$/.test(rest[0]!)))) return true
  const dry = DRY[sub]
  return !!dry && rest.some((x) => dry[0].test(x)) && rest.every((x) => (x.startsWith('-') ? dry[1].test(x) : /^[\w./:@+-]+$/.test(x)))
}
function changesTree(sub: string, rest: string[]): boolean {
  if (!TREE_GIT.includes(sub)) return false
  if (readsOnly(sub, rest)) return false
  const pos = positional(rest)
  if (sub === 'symbolic-ref') return pos.length > 1 || rest.some((x) => /^(-d|--delete)$/.test(x))
  if (sub === 'submodule' && !pos.length) return false
  return !READS[sub]?.test(pos[0] ?? '')
}
/** 작업 트리의 자리나 하위 명령의 뜻을 바꾸는 설정 (-c · --config-env 의 값): core.worktree · core.bare · alias.* · 다른 설정 파일 끼우기 */
const TREE_CONFIG = /^(alias\.|core\.(worktree|bare)\b|include(if)?\.)/i
/** 그런 설정이거나, 이름 · 값을 변수 · 치환으로 적어 무엇인지 모르는 설정 */
const treeConfig = (v: string) => TREE_CONFIG.test(v) || /[$`\uE000-\uE003]|SUBST/.test(v)

/** git 한 번: opts = 하위 명령 앞의 옵션들, sub = 하위 명령, rest = 그 뒤 */
export function noteGit(opts: string[], sub: string, rest: string[]): void {
  if (!seen) return
  const at: string[] = [], also: string[] = []
  let odd = false
  for (let k = 0; k < opts.length; k++) {
    const x = opts[k]!
    const joined = /^--(?:git-dir|work-tree)=(.*)$/.exec(x)
    if (joined) also.push(joined[1]!)
    else if (x === '-C') at.push(opts[++k] ?? '')
    else if (x === '--git-dir' || x === '--work-tree') also.push(opts[++k] ?? '')
    else if (x === '-c' || x === '--config-env') { if (treeConfig(opts[++k] ?? '')) odd = true }
    else if (x.startsWith('--config-env=')) { if (treeConfig(x.slice(13))) odd = true }
    else if (/^(--namespace|--super-prefix|--attr-source)$/.test(x)) k++
  }
  const named = /^[A-Za-z][\w-]*$/.test(sub)
  // 하위 명령을 변수 · 치환으로 적었거나(git $SUB), 별명 · 작업 트리 설정을 끼웠으면 무엇을 어디서 할지 모른다
  if (!(odd || (sub !== '' && !named) || changesTree(sub, rest))) return
  put({ sub: named ? sub : '?', at, also, unknown: odd || !named || ![...at, ...also].every(literalDir) })
}

/** gh 한 번 (a = gh 뒤의 낱말) */
export function noteGh(a: string[]): void {
  // 하위 명령 앞에 옵션과 그 값이 올 수 있다(gh -R 주인/저장소 pr checkout 3): 이어진 두 낱말을 어디서든 찾는다
  const has = (one: string, two: string) => a.some((x, i) => x === one && a[i + 1] === two)
  if (has('pr', 'checkout')) put({ sub: 'gh pr checkout', at: [], also: [], unknown: false })
  if (has('repo', 'sync')) put({ sub: 'gh repo sync', at: [], also: [], unknown: false })
  if (has('pr', 'merge') && a.some((x) => x === '--delete-branch' || /^-[a-zA-Z]*d/.test(x))) put({ sub: 'gh pr merge --delete-branch', at: [], also: [], unknown: false })
}

/** cd · chdir · pushd · popd 한 번 (a = 그 뒤의 낱말) */
export function noteCd(prog: string, a: string[]): void {
  if (!seen) return
  const args = a.filter((x) => x !== '--' && !/^-[LPeqs@]+$/.test(x))
  if ((prog !== 'cd' && prog !== 'chdir') || args.length > 1 || args.some((x) => /^[-+]/.test(x) || !literalDir(x))) { seen.lost = true; return }
  const to = args[0] ?? '~'
  // 이름만 적은 곳(cd app)은 CDPATH 에서도 찾는다: 어디인지 모른다
  if (!/^(\/|~(\/|$)|\.\.?(\/|$))/.test(to)) { seen.lost = true; return }
  if (seen.cds.size < CDS_MAX) seen.cds.add(to); else seen.lost = true
}
const CDS_MAX = 4
const GITS_MAX = 64

function put(g: TreeGit): void {
  if (!seen) return
  if (seen.gits.size >= GITS_MAX) { seen.lost = true; return }
  seen.gits.set(JSON.stringify([g.sub, g.at, g.also, g.unknown]), g)
}

/**
 * 글 어디에 있든 지금 폴더 · 저장소 자리를 바꾸는 것: git 의 환경 변수(GIT_DIR · GIT_WORK_TREE · GIT_CONFIG_* …), CDPATH · 저절로 cd(zsh), 폴더를 바꿔 돌리는 옵션,
 * 그리고 HOME 을 값 읽기($HOME) 말고 다른 꼴로 적은 것(HOME=… · export · read · unset: ~ 가 가리키는 곳이 바뀐다)
 */
const LOST = /\bGIT_[A-Z_]+|CDPATH|cdpath|auto_?cd|AUTO_?CD|--chdir|(?<![$\w{])HOME\b/
/**
 * env -C <폴더> (묶어 쓴 -iC 도): env 가 든 조각(이음표 사이)에 -…C 옵션이 있으면 그렇게 본다. 조각마다 두 번 훑는다
 * (한 정규식으로 `env … -C` 를 찾으면 env 가 되풀이된 긴 글에서 걸리는 시간이 길이의 제곱으로 는다, 2차 검토)
 */
const envChdir = (cmd: string) => cmd.includes('env') && cmd.split(/[;&|\n]/).some((piece) => /\benv\b/.test(piece) && /\s-[A-Za-z]*C/.test(piece))

/** run 이 글을 읽는 동안 만난 것을 모은다 (cmd = 그 글: 글 어디에 있든 자리를 바꾸는 것을 먼저 본다) */
export function watchTree(cmd: string, run: () => void): TreeSeen {
  const before = seen
  const mine = { gits: new Map<string, TreeGit>(), cds: new Set<string>(), lost: LOST.test(cmd) || envChdir(cmd) }
  seen = mine
  try { run() } finally { seen = before }
  return { gits: [...mine.gits.values()], cds: [...mine.cds], lost: mine.lost }
}
