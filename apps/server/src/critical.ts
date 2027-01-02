/** 크리티컬한 허락 목록: 중앙의 chat_answer 거르기(agentKid criticalOf)와 자동 모드의 명령 판정(agentPolicy)이 함께 쓴다 (centralBrief.ts에서 나눔) */
import os from 'node:os'
import { commandKind, DELETES, heredocBodiesRemoved, leading, shellSegments, shellWords, touchesSecret, unreadAsk, wrappedTexts, type HeavyTarget } from '@rw/core'
import { APP_RID } from '@rw/core/contract/agentChats'

/**
 * 크리티컬한 허락 (11/18 사용자 "허락이 크리티컬한 것이 아니면 자동이면 좋을 것 같아").
 * 이것만 사용자에게 남기고, 나머지(일반 계획 승인 · 일상적인 확인)는 중앙이 사용자 말을 근거로 chat_answer로 답한다.
 * 중앙의 답은 앱이 이 목록으로 다시 가린다 (criticalOf: 맞으면 409)
 */
export const CRITICAL = [
  // squash 합치기는 중앙 · 하위 대화가 CI 통과 뒤 직접 한다 (11/19 "중앙은 깃 편집 권한"): squash가 아닌 합치기와 main에 바로 푸시만 남긴다
  // git 전역 옵션은 한 낱말을 한 가지로만 읽는다 (-C · -c 뒤는 값): 옵션 30개에 25초 넘게 되짚던 꼴을 고침 (11/30 검토)
  { key: 'merge', ko: 'squash가 아닌 PR 합치기 · main에 바로 푸시', en: 'merging a pull request other than by squash, or pushing straight to main', re: /\bgh\s+pr\s+merge\b(?!.*(--squash\b|\s-s\b))|\bgit(?:\s+(?:-[Cc]\s+\S+|-(?![Cc](?:\s|$))-?[A-Za-z0-9][\w-]*(?:=\S+)?))*\s+push\b.*\b(main|master)\b/i },
  { key: 'restart', ko: '앱 다시 시작', en: 'restarting the app', re: /service:restart|launchctl|\brestart\b|다시 시작|재시작/i },
  { key: 'delete', ko: '지우기 · 덮어쓰기', en: 'deleting or overwriting', re: /\brm\s|\brmdir\b|\bgit\s+(reset\s+--hard|clean|checkout\s+--|restore)\b|--force\b|\bpush\s+-f\b|overwrite|덮어|지우/i },
  // nc · ftp · telnet · socat 은 흔한 낱말 조각이라(grep -nc · docs/ftp.md) 명령 자리(줄 처음 · | ; & ( 따옴표 뒤 · sudo · env · command … 뒤)에서만 본다 (11/30 재검토)
  { key: 'outside', ko: '외부로 내보내기', en: 'sending something outside', re: /\b(curl|wget|scp|rsync|ssh)\b|(?:^|[|;&\n('"`]|\b(?:sudo|env|command|exec|nohup|time|xargs|then|do)\s)\s*(?:sftp|ftp|telnet|nc|ncat|netcat|socat)\b(?![./-])|\/dev\/(tcp|udp)\/|\bnpm\s+publish\b|\bgh\s+(issue|release|gist|api|pr\s+(comment|review|close|edit))\b/i },
  // git 내부(.git의 훅 · 설정)는 git이 실행하는 곳이라 크리티컬 (11/30 사용자 결정 「네트워크만 크리티컬」에서 git 내부는 남김. 그 전에는 「외부로 내보내기」로 묶였다)
  { key: 'git', ko: 'git 내부(훅 · 설정) 고치기', en: 'changing git internals (hooks or settings)', re: /\.git\/(hooks|config|info)\b|\bcore\.hooksPath\b/i },
  { key: 'notes', ko: '연구 노트 · 개념 노트 변경 확정', en: 'changing research or concept notes', re: /note_edit|note_new|concept_edit|concept_new|edit_note|new_note|edit_concept|new_concept|edit_review/i }, // 옛 도구 이름은 저장된 카드에 남아 있다 (12/27)
  // 낱말 token · 토큰만으로는 잡지 않는다: 「이미지 토큰 비용」 웹 검색이 돈 · 계정으로 잡혔다 (11/23)
  { key: 'money', ko: '돈 · 계정', en: 'money or accounts', re: /billing|payment|subscri|password|credential|secret|api[ _-]?key|(access|auth|api|bearer|refresh|oauth)[ _-]?token|\b(GH|GITHUB|NPM)_TOKEN\b|\blogin\b|keychain|결제|구독|계정|비밀번호|(접근|인증) ?토큰/i },
] as const
export type Critical = (typeof CRITICAL)[number]
/** 카드가 크리티컬한 까닭: 목록의 한 줄이거나, 같은 열쇠에 그 카드만의 이름 */
export interface CriticalWhy { key: Critical['key']; ko: string; en: string }
/** 고위험 영역 PR의 app_merge 카드의 이름 (열쇠는 합치기) */
export const RISK_MERGE_WHY: CriticalWhy = { key: 'merge', ko: '고위험 영역 PR 합치기', en: 'merging a pull request that touches a high-risk area' }
/** 읽지 못한 명령의 카드 (12/2 C2, agentPolicy.ts unreadUserOnly): 까닭 칸은 외부로 내보내기 그대로이고 이름만 따로 적는다 */
export const UNREAD_WHY: CriticalWhy = { key: 'outside', ko: '읽지 못한 명령', en: 'a command the app could not read' }
/** 무거운 카드 (heavyOf, 12/9): 중앙이 답하지 않는다. 까닭 칸은 지우기 · 덮어쓰기이고 이름만 따로 적는다 (계약의 까닭 목록을 늘리지 않는다) */
export const HEAVY_WHY: CriticalWhy = { key: 'delete', ko: '되돌릴 수 없는 일', en: 'something that cannot be undone' }
/** 앱 고치기 대화가 보호 경로를 고치는 카드 (12/4 D3, agentPolicy.ts protectedAsk): 까닭 칸은 지우기 · 덮어쓰기이고 이름만 따로 적는다 (계약의 까닭 목록을 늘리지 않는다) */
export const PROTECTED_WHY: CriticalWhy = { key: 'delete', ko: '보호 경로 고치기', en: 'changing a protected path' }
/** PR 닫기 카드 (prClose.ts closeAsk): 까닭 칸은 외부로 내보내기이고 이름만 따로 적는다 */
export const PR_CLOSE_WHY: CriticalWhy = { key: 'outside', ko: 'PR 닫기', en: 'closing a pull request' }
/** PR 댓글 카드 (prComment.ts commentAsk): 위와 같다 */
const PR_COMMENT_WHY: CriticalWhy = { key: 'outside', ko: 'PR 댓글', en: 'commenting on a pull request' }
/** 저장소의 훅을 켜는 카드의 도구 이름 (agyGuard.ts). 카드에는 파일 이름만 있고 내용은 바뀔 수 있어, 「늘」 없이 그때마다 사용자에게 묻는다 */
export const REPO_HOOKS = ['저장소의 훅 켜기', 'Repository hooks'] as const
export const isRepoHooks = (tool: string): boolean => REPO_HOOKS.some((x) => x === tool)
/** 그 카드의 까닭: 칸은 git 내부(훅 · 설정)이고 이름만 따로 적는다 */
export const REPO_HOOKS_WHY: CriticalWhy = { key: 'git', ko: REPO_HOOKS[0], en: 'turning on the hooks of a repository' }

const of = (key: Critical['key']) => CRITICAL.find((c) => c.key === key)!

/**
 * 자동 모드에서 한 번 묻는 명령 (11/23 "클로드 자동 모드처럼"): 위 목록의 합치기 · 다시 시작 · 외부로 내보내기 · 돈 · 계정을 명령 줄에서 본다.
 * 지우기는 commandKind가 본다. 따옴표 안 글은 빼고 본다 (grep "restart" 같은 찾기가 걸리지 않게).
 * 그래서 빠지는 감싼 명령(sh -c "…" · eval "…" · xargs · find -exec · $( … ))은 안의 글을 꺼내 같은 판정을 다시 돌린다 (11/30 피드백 「허락 판정」)
 */
const COMMAND_CRITICAL: { key: Critical['key']; re: RegExp }[] = [
  { key: 'merge', re: of('merge').re },
  { key: 'restart', re: /service:restart|\blaunchctl\b|\bbrew\s+services\b/i },
  { key: 'outside', re: of('outside').re },
  { key: 'money', re: /\bsecurity\s+[a-z-]*(password|keychain|certificate|identity)|\bgh\s+auth\b|\b(npm|pnpm|yarn)\s+(login|logout|adduser|token)\b|\bclaude\s+(login|logout|setup-token)\b|\b(gcloud|az)\s+(auth|login)\b|\baws\s+configure\b/i },
]
/** 감싼 명령을 따라 들어가는 깊이의 한도: 넘으면 무엇을 돌리는지 모르니 외부로 내보내기로 본다 */
const UNWRAP_MAX = 4
export function commandCritical(cmd: string, depth = 0): Critical | undefined {
  const bare = cmd.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, ' ')
  const hit = COMMAND_CRITICAL.find((c) => c.re.test(bare))
  if (hit) return of(hit.key)
  const inner = wrappedTexts(cmd)
  if (inner.length && depth >= UNWRAP_MAX) return of('outside')
  for (const text of inner) { const c = commandCritical(text, depth + 1); if (c) return c }
  return undefined
}

/** 읽기로 보았어도 낱말 목록을 거르지 않고 보는 줄: 여러 줄 · 백틱 · 빈칸으로 여는 ${ (겹쳐 쓴 글) · 환경 변수(env) · 셸이 네트워크를 여는 파일 이름(/dev/tcp · /dev/udp) */
const NOT_PLAIN_READ = /[\n\r`]|\$\{\s|\benv\b|\/dev\/(tcp|udp)\//i
/**
 * 자동 모드가 보는 줄의 크리티컬. readOnly = 판정이 줄 전체를 읽기나 gh 읽기로 보았다: 단순한 한 줄이면 줄에 든 낱말(cat docs/curl.md · gh issue view)로는 묻지 않는다 (명세 132).
 */
export const lineCritical = (cmd: string, readOnly: boolean): Critical | undefined => (readOnly && !NOT_PLAIN_READ.test(cmd) ? undefined : commandCritical(cmd))

/** 허락 카드에서 크리티컬 판정이 보는 칸 (저장된 카드 · 판정이 막 만든 물음 둘 다) */
export interface CardLike { tool: string; summary: string; does?: string | undefined; once?: boolean | undefined; critical?: string | undefined }
/**
 * 그 허락이 크리티컬하면 그 까닭 (CRITICAL 가운데 하나). 중앙의 chat_answer 거르기(agentKid criticalOf)와 판정(agentLoopback appCallAsk)이 같은 함수를 쓴다.
 * 연구 프로젝트에서 고치기는 노트 변경이라 크리티컬. 「외부」 카드는 판정이 적은 까닭(critical)을 따른다 (11/30 사용자 결정 「네트워크만 크리티컬」):
 * 네트워크 · 시스템 프로그램은 외부로 내보내기, 합치기 · 다시 시작 · 지우기 · 돈 · 계정 · git 내부는 그 이름, 작업 폴더 밖 읽기 · 임시 폴더 쓰기 때문에만
 * 묻는 카드(none)는 중앙이 답한다(agentOutside.ts). 까닭이 없는 옛 「외부」 카드는 전처럼 외부로 내보내기다
 */
export function criticalCard(a: CardLike, rid: string): CriticalWhy | undefined {
  if (a.does === 'delete') return of('delete')
  if (a.does === 'edit' && a.once && a.critical === 'delete') return PROTECTED_WHY
  // 고위험 영역 PR의 app_merge 카드 (12/1, highRisk.ts riskAsk): 까닭 칸은 합치기 그대로이고(계약의 까닭 목록을 늘리지 않는다) 이름만 따로 적는다.
  // 다른 합치기 카드(git push origin main 등)의 이름은 그대로다
  if (a.tool === 'app_merge' && a.critical === 'merge') return RISK_MERGE_WHY
  if (a.tool === 'pr_close') return PR_CLOSE_WHY
  if (a.tool === 'pr_comment') return PR_COMMENT_WHY
  if (isRepoHooks(a.tool)) return REPO_HOOKS_WHY
  // 읽지 못한 명령 (12/2): 실행 카드 가운데 「늘」 없이 크리티컬인 것은 이것뿐이다 (다른 외부 카드는 does가 outside). 줄의 낱말로 더 구체적인 까닭(main에 푸시 등)이 있으면 그 이름
  if (unreadAsk(a)) return criticalCard({ ...a, critical: undefined }, rid) ?? UNREAD_WHY
  if (a.critical && a.critical !== 'none') return CRITICAL.find((x) => x.key === a.critical)
  // none 이어도 아래의 비밀 · 크리티컬 낱말은 그대로 본다 (11/30 검토: 폴더 밖 경로를 붙였다고 덜 크리티컬해지지 않게)
  if (a.does === 'outside' && a.critical !== 'none') return of('outside')
  if (rid !== APP_RID && a.does === 'edit') return of('notes')
  // 비밀이 든 곳 읽기는 계정 일이다. 웹 보기는 검색어의 낱말(token · cost)로 크리티컬하게 보지 않는다 (11/23)
  if (touchesSecret(a.summary)) return of('money')
  if (a.does === 'web' || /^Web(Search|Fetch)$/.test(a.tool)) return undefined
  const s = `${a.tool} ${a.summary}`
  return CRITICAL.find((x) => x.re.test(s))
}

/**
 * 무거운 허락 (12/9 할 일 31, 12/5 · 12/8 사용자 결정 「허락을 가볍고 무거운 둘로 나눈다」): 묻는 카드 가운데 git으로 되돌릴 수 없는 일(작업 원칙의 목록)은
 * 사용자가 「사용자는 <대상>을 허용합니다」를 쳐서 허락한다(문장은 ask-heavy.ts). 묻는지 · 누가 답하는지의 판정은 바꾸지 않고, 이미 묻는 카드에 대상만 붙인다.
 * - 지우기: 삭제 카드(does = delete)와, 하는 일 없이 묻는 명령 카드(앱 고치기의 묻기 · 비밀) · 외부 카드 가운데 지우는 줄. git이 아는 파일인지는 보지 않는다(무거운 쪽)
 * - git 기록 지우기: 강제 올리기 · 원격 브랜치 지우기 (git push --force · -f · +ref · --delete · :ref · --mirror). 지우는 git(reset --hard · clean · branch -D …)은 삭제 카드다
 * - 남에게 닿는 보내기: 메일 · 메시지 · 공개 게시(꾸러미 올리기 · gh issue · release · gist · PR 의견 · 쓰는 gh api · 저장소 공개) · 보내는 MCP 도구.
 *   내 저장소에 올리기(강제가 아닌 git push)와 PR 열기는 가볍다 (12/8 사용자)
 * - 저장된 데이터의 형식 이전은 앱이 스스로 하는 일이라 묻는 카드가 없다. 보호 경로 고치기(PROTECTED_WHY)는 편집이라 가볍다
 */
/**
 * 한 조각의 대상. unseen = 앱이 무엇을 하는지 읽지 못한 조각(변수인 명령 낱말 · 표준 입력을 읽는 셸 · 너무 깊은 감싸기 …): 되돌릴 수 없는 일이 보인 것이 아니라
 * 문장을 받지 않고, 카드가 읽지 못했다고 알린 뒤 한 번 누르게 한다 (12/23 사용자 결정. 그 전에는 명령 전문이 칠 문장이 되어 읽지 않고 붙여 넣었다).
 * wrap = 다른 명령을 감싼 조각(sh -c · eval): 안에서 대상을 찾으면 그것으로 바꾼다. fed = 읽지 못한 까닭이 셸에 먹인 글: 그 글이 줄에 적혀 있으면(echo · 히어독 · <<<) 안을 마저 본다
 */
interface Piece extends HeavyTarget { unseen?: true; wrap?: true; fed?: true }
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const base = (w: string | undefined) => (w ?? '').split('/').pop()!
const run = (seg: string): Piece => ({ ko: `${flat(seg)} 실행`, en: `running ${flat(seg)}` })
const unseen = (seg: string): Piece => ({ ...run(seg), unseen: true })
/** 보이는 낱말: 빈칸이나 셸 글자가 든 것은 따옴표로 (대상 글 · commandKind에 다시 넣을 때) */
const shown = (w: string) => (/^[\w@%+=:,./~-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)
const SUDO_VALUE = /^(-[A-Za-z]*[ugCDhprtTU]|--(user|group|chdir|host|prompt|role|type|other-user|close-from|command-timeout))$/
/** 앞말을 뗀다: sudo · doas(와 옵션 · 옵션 값), 그리고 time · nice · nohup · env · 변수 대입 (leading) */
function bare(w0: string[], pkg = true): string[] {
  let w = w0
  for (let n = 0; n < 8; n++) {
    const before = w.length
    if (/^(sudo|doas)$/.test(base(w[0]))) {
      w = w.slice(1)
      while (w.length && w[0]!.startsWith('-')) { const o = w[0]!; w = w.slice(SUDO_VALUE.test(o) ? 2 : 1); if (o === '--') break }
    }
    w = leading(w, pkg).rest
    if (w.length === before) break
  }
  return w
}
/** 출력 돌리기(> log · 2>/dev/null · 2>&1)를 뗀 낱말: 그 파일은 명령의 대상이 아니다 */
const redirectsRemoved = (args: string[]) => args.filter((a, i) => !/^(\d*|&)>/.test(a) && !/^(\d*|&)>[>|]?$/.test(args[i - 1] ?? ''))
/** 첫 하위 명령 앞의 값을 받는 옵션 (그 값은 하위 명령이 아니다) */
const positional = (args: string[], value: RegExp) => { const out: string[] = []; for (let i = 0; i < args.length; i++) { const a = args[i]!; if (a.startsWith('-')) { if (value.test(a)) i++; continue } out.push(a) } return out }
const PUSH_HEAVY = ['--force', '--force-with-lease', '--force-if-includes', '--delete', '--mirror', '--prune']
const MAILERS = new Set(['mail', 'mailx', 'sendmail', 'mutt', 'neomutt', 'msmtp', 'swaks', 's-nail'])
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish'])
const INTERPRETERS = /^(python[\d.]*|node|ruby|perl|php|deno|osascript)$/
const PMS = new Set(['npm', 'pnpm', 'yarn', 'bun', 'npx', 'pnpx', 'bunx', 'corepack'])
/** push 뒤의 낱말에 강제 올리기 · 원격 지우기가 적혀 있는지 (묶은 -fu · 줄인 --forc · +main · :old · {+a,b} 포함) */
const pushForced = (rest: string[]) => rest.some((a) => (/^-[^-]/.test(a) && /[fd]/.test(a.slice(1))) || (a.startsWith('--') && a.length >= 3 && PUSH_HEAVY.some((h) => h.startsWith(a.split('=')[0]!))) || /^[+:]|[{,][+:]/.test(a) || /^--(receive-pack|exec)(=|$)/.test(a))
type Values = Map<string, string[]>
const unquoted = (v: string) => v.replace(/^\(|\)$|\$'|["'\\]/g, '').trim()
/**
 * 줄에 글자로 적힌 변수 값 (F=--force · for f in … · set -- … · 함수와 sh -c 에 넘긴 말은 '@'). 읽지 못한 push 에 강제 올리기가 적혀 있는지 볼 때만 쓴다:
 * 어느 값이 쓰이는지 가리지 않고 모두 본다(문장을 더 받는 쪽). 값이 많으면 마지막 것에 이어 붙인다
 */
function writtenValues(text: string, segs: string[], outer: Values | undefined): Values {
  const vals: Values = new Map([...(outer ?? [])].map(([k, v]) => [k, [...v]]))
  const add = (k: string, raw: string) => {
    const v = unquoted(raw), had = vals.get(k)
    if (!v || had?.includes(v)) return
    if (!had) vals.set(k, [v]); else if (had.length < 8) had.push(v); else had[7] += ` ${v}`
  }
  for (const m of text.matchAll(/(?:^|[\s;&|({])([A-Za-z_]\w*)\+?=(\([^)]{0,2000}\)|\$?'[^']{0,2000}'|"(?:[^"\\]|\\.){0,2000}"|[^\s;&|)]*)/g)) add(m[1]!, m[2]!)
  for (const m of text.matchAll(/\bfor\s+(\w+)\s+in\s+([^;\n]{0,2000})/g)) for (const x of m[2]!.split(/\s+/)) add(m[1]!, x)
  for (const m of text.matchAll(/\bread\s+(?:-\w+\s+)*(\w+)\s*<<<\s*(\$?'[^']{0,2000}'|"[^"]{0,2000}"|[^\s;&|)]+)/g)) add(m[1]!, m[2]!)
  for (const m of text.matchAll(/\bprintf\s+-v\s+(\w+)\s+([^;&|\n]{0,2000})/g)) for (const x of m[2]!.split(/\s+/)) add(m[1]!, x)
  for (const m of text.matchAll(/\bset\s+--\s+([^;&|\n]{0,2000})/g)) add('@', m[1]!)
  const funcs = new Set([...text.matchAll(/([\w-]+)\s*\(\s*\)/g)].map((m) => m[1]!))
  for (const seg of segs) {
    const w = bare(shellWords(seg))
    if (funcs.has(w[0]!) && w.length > 1) add('@', w.slice(1).join(' '))
    const c = SHELLS.has(base(w[0])) ? w.findIndex((x) => /^-[a-z]*c$/.test(x)) : -1
    if (c > 0 && w.length > c + 2) add('@', w.slice(c + 2).join(' '))
  }
  return vals
}
const TRIES = 64
/** 조각의 변수 · 기본값(${F:---force}) · $(echo …)를 적힌 값으로 바꾼 글들 */
function filledIn(seg: string, vals: Values): string[] {
  let texts = [seg.replace(/\$(?=')/g, '').replace(/"(\$(?:[@*]|\{\w+\[[@*]\]\}|\{[@*]\}))"/g, '$1').replace(/\$\(\s*(?:echo|printf)\s+([^()]*)\)|`\s*(?:echo|printf)\s+([^`]*)`/g, (_, a, b) => unquoted(a ?? b))]
  // 값 안에 다른 변수가 든 것(A=--force; B=$A)까지 세 번
  for (let round = 0; round < 3; round++) {
    texts = texts.flatMap((t) => { const d = t.replace(/\$\{\w+:?[-=+]([^{}]*)\}/g, (_, x) => unquoted(x)); return d === t ? [t] : [d, t.replace(/\$\{(\w+):?[-=+][^{}]*\}/g, '${$1}')] })
    const names = new Set(texts.flatMap((t) => [...t.matchAll(/\$(?:[=~^]{0,2}(\w+|[@*])|\{[=~^]{0,2}(\w+|[@*]))/g)].map((m) => m[1] ?? m[2]!)))
    let changed = false
    for (const name of names) {
      const values = vals.get(/^(\d|\*)$/.test(name) ? '@' : name)
      if (!values) continue
      changed = true
      const re = new RegExp(`\\$(?:[=~^]{0,2}${name === '*' ? '\\*' : name}${/\w/.test(name) ? '\\b' : ''}|\\{[=~^]{0,2}${name === '*' ? '\\*' : name}(?:\\[[^\\]]*\\])?\\})`, 'g')
      const use = texts.length * values.length > TRIES ? [values.join(' ')] : values
      texts = texts.flatMap((t) => use.map((v) => t.replace(re, () => v)))
    }
    if (!changed) break
  }
  return texts
}
/** 셸이 펼치는 중괄호 ({--force,origin} · --{force,quiet}). 너무 많으면 조각마다 */
function braces(word: string): string[] {
  let out = [word]
  for (let n = 0; n < 8 && out.some((x) => /\{[^{}]*,[^{}]*\}/.test(x)); n++) {
    out = out.flatMap((x) => { const m = /^([\s\S]*?)\{([^{}]*,[^{}]*)\}([\s\S]*)$/.exec(x); return m ? m[2]!.split(',').map((p) => m[1]! + p + m[3]!) : [x] })
    if (out.length > TRIES) return word.split(/[{},]/)
  }
  return out
}
/**
 * git 설정으로 적은 강제 올리기 (git -c · --config-env · GIT_CONFIG_KEY_n). rest = 하위 명령 자리부터의 낱말.
 * remote.x.mirror(= --mirror) · remote.x.push=+… (= +ref) · remote.x.receivepack(= --receive-pack) · 별칭(alias.p='push -f', alias.p=push 뒤의 -f). 모르는 값은 켠 것으로 본다
 */
function forcedConfig(key: string, value: string | undefined, rest: string[]): boolean {
  if (/^alias\./i.test(key)) { const words = unquoted(value ?? '').split(/\s+/), at = words.indexOf('push'); return at >= 0 && pushForced([...words.slice(at + 1), ...rest]) }
  if (/^remote\..*\.mirror$/i.test(key)) return !/^(false|no|off|0|)$/i.test(value ?? 'true')
  if (/^remote\..*\.push$/i.test(key)) return value === undefined || /^[+:]/.test(value)
  return /^remote\..*\.receivepack$/i.test(key)
}
/** 읽지 못한 조각에 강제 올리기가 글자로 적혀 있는지: 변수 · 중괄호를 적힌 값으로 펼치고 git 설정까지 본다 (12/23 둘째 독립 검토) */
function forcedPush(seg: string, vals: Values): boolean {
  return filledIn(seg, vals).some((t) => {
    const w = shellWords(t).flatMap(braces)
    const at = w.indexOf('push')
    if (at >= 0 && pushForced(w.slice(at + 1))) return true
    const git = w.findIndex((x) => base(x) === 'git')
    const from = git < 0 ? 0 : git + 1
    const sub = from + (git < 0 ? 0 : gitGlobals(w.slice(from)).length)
    // 하위 명령이 모르는 변수면 그 뒤에 적힌 강제 옵션을 본다
    if (git >= 0 && /[$`]/.test(w[sub] ?? '') && pushForced(w.slice(sub + 1))) return true
    const split = (x: string): [string, string | undefined] => { const i = x.indexOf('='); return i < 0 ? [x, 'true'] : [x.slice(0, i), x.slice(i + 1)] }
    const configs: [string, string | undefined][] = []
    for (let i = from; i < w.length; i++) {
      if (w[i] === '-c' && i + 1 < w.length) configs.push(split(w[i + 1]!))
      const env = w[i] === '--config-env' ? w[i + 1] : /^--config-env=(.*)$/.exec(w[i]!)?.[1]
      if (env) { const [key, name] = split(env); const got = vals.get(name ?? ''); if (got) configs.push(...got.map((v): [string, string] => [key, v])); else configs.push([key, undefined]) }
    }
    for (const [name, keys] of vals) {
      const n = /^GIT_CONFIG_KEY_(\d+)$/.exec(name)?.[1]
      if (n !== undefined) for (const key of keys) for (const v of vals.get(`GIT_CONFIG_VALUE_${n}`) ?? [undefined]) configs.push([key, v])
      if (name === 'GIT_CONFIG_PARAMETERS') for (const x of keys.flatMap((k) => k.split(/\s+/))) configs.push(split(x))
    }
    const pushes = at >= 0 || /[$`]/.test(w[sub] ?? '')
    return configs.some(([key, v]) => (pushes || /^alias\./i.test(key)) && forcedConfig(key, v, w.slice(sub + 1)))
  })
}
// osascript 의 글에서 되돌릴 수 없는 일을 말하는 낱말
const OSA_HEAVY = /mail|messages|send|delete|trash/i
// 늘 보내는 주소 (메시지 · 메일 보내기 API의 그 메서드): 몸 없이 불러도 보낸다
const SEND_URL = /api\.telegram\.org\/bot[^/\s]*\/(send|forward|copy)\w*|slack\.com\/api\/chat\.(post|schedule|me)\w*|^smtps?:\/\//i
const LOCAL_URL = /^(https?:\/\/)?(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?(\/|$)/i
const URLISH = /:\/\/|^[\w-]+(\.[\w-]+)+(:\d+)?(\/|$)/
/** curl · wget · httpie 가 몸을 싣거나 GET 아닌 메서드로 부르는지 (묶은 짧은 옵션 -sd 포함) */
function sends(prog: string, args: string[]): boolean {
  const method = (m: string | undefined) => !!m && !/^(GET|HEAD|OPTIONS)$/i.test(m)
  if (prog === 'curl') {
    return args.some((a, i) => /^-[a-zA-Z]*[dFT]/.test(a) || /^--(data|form|json|upload-file)/.test(a) || (/^-[a-zA-Z]*X$|^--request$/.test(a) && method(args[i + 1])) || method(/^-[a-zA-Z]*X(.+)$|^--request=(.+)$/.exec(a)?.slice(1).find(Boolean)))
  }
  if (prog === 'wget') return args.some((a, i) => /^--(post|body)-(data|file)/.test(a) || (a === '--method' && method(args[i + 1])) || method(/^--method=(.+)$/.exec(a)?.[1]))
  return args.some((a) => /^(POST|PUT|PATCH|DELETE)$/i.test(a) || /^[\w.-]+(:=|==?|@)/.test(a) || /^--(form|multipart|raw)/.test(a))
}

/** sendPiece 가 가리는 프로그램 전부 (인터프리터 INTERPRETERS 는 따로 본다). 긴 줄에서 뒤 전부를 읽을 낱말(HEAVY_STARTS)이 이 목록을 그대로 쓴다 */
const SEND_STARTS = new Set([...SHELLS, ...PMS, ...MAILERS, 'git', 'cargo', 'poetry', 'uv', 'flit', 'hatch', 'gem', 'docker', 'podman', 'twine', 'vsce', 'ovsx', 'aws', 'rsync', 'glab', 'ssh', 'gh', 'curl', 'wget', 'http', 'https', 'xh', 'xhs'])
/** 남에게 닿는 보내기 · git 기록 지우기 한 조각 (앞말을 뗀 낱말). raw = 따옴표가 남은 조각 글 (변수 · 치환을 본다). 해 보기(--dry-run)도 무겁다(가장 단순하게, 12/9 재검토). cmd = 히어독 본문까지 든 줄 전부 */
function sendPiece(w: string[], raw: string, depth: number, outside: boolean, cmd: string): Piece | undefined {
  const prog = base(w[0]), args = w.slice(1)
  // 목록에 없는 프로그램은 읽지 않는다: 아래에 갈래를 더하면 SEND_STARTS 에도 더해야 그 갈래가 돈다 (명세 131 독립 검토)
  if (!SEND_STARTS.has(prog) && !INTERPRETERS.test(prog)) return undefined
  const VAR = /[$`]/
  if (prog === 'git') {
    const p = positional(args, /^-[Cc]$|^--(git-dir|work-tree|namespace|exec-path|config-env)$/)
    // 변수인 하위 명령: 무엇을 하는지 모른다. 강제 옵션이 적혀 있으면 강제 올리기로 본다
    if (VAR.test(p[0] ?? '')) return pushForced(args.slice(args.indexOf(p[0]!) + 1)) ? run(raw) : unseen(raw)
    // 기록을 통째로 다시 쓰는 명령 (git 기록 지우기) · 메일로 보내는 명령
    if (p[0] === 'filter-branch' || p[0] === 'send-email') return run(raw)
    // 강제로 지우는 작업 트리 지우기 (git에 없는 변경을 잃는다)
    if (p[0] === 'worktree' && p[1] === 'remove' && args.some((a) => a === '--force' || /^-[a-z]*f/.test(a))) return run(raw)
    if (p[0] !== 'push') return undefined
    const rest = args.slice(args.indexOf('push') + 1)
    if (pushForced(rest)) return run(raw)
    // 변수 · 치환이나 셸이 펼치는 글자({ } * ? [ ] ~)가 든 push 는 무엇을 올리는지 모른다
    return /[$`]/.test(raw) || rest.some((a) => /[{}*?[\]~]/.test(a)) ? unseen(raw) : undefined
  }
  // 꾸러미 올리기: 꾸러미 관리자 뒤 낱말 어디에든 publish 가 있으면 (앞에 옵션 · npx npm · corepack pnpm 이 와도)
  if (PMS.has(prog)) return args.includes('publish') ? run(raw) : VAR.test(positional(args, /^$/)[0] ?? '') ? unseen(raw) : undefined
  if (/^(cargo|poetry|uv|flit|hatch)$/.test(prog)) return args.includes('publish') ? run(raw) : undefined
  if (prog === 'gem' || prog === 'docker' || prog === 'podman') return args.includes('push') || args.includes('--push') ? run(raw) : undefined
  if (prog === 'twine') return args.includes('upload') ? run(raw) : undefined
  if (INTERPRETERS.test(prog) && args[0] === '-m' && /^(twine|flit|hatch|poetry)$/.test(args[1] ?? '') && args.some((a) => /^(upload|publish)$/.test(a))) return run(raw)
  if (/^(vsce|ovsx)$/.test(prog) && args.includes('publish')) return run(raw)
  if (prog === 'aws' && args[0] === 's3' && (/^(rm|rb)$/.test(args[1] ?? '') || args.includes('--delete'))) return run(raw)
  // 바깥 카드의 인터프리터 한 줄 · 표준 입력 글(python -c · node -e · python -m · 히어독): 안을 모른다
  if (outside && INTERPRETERS.test(prog) && (args.some((a) => /^-[cem]$/.test(a)) || args.includes('-') || !positional(args, /^-[WXO]$/).filter((x) => !/^\d*[<>]/.test(x)).length)) {
    // osascript 의 글이 메일 · 메시지 · 보내기 · 지우기를 말하면 되돌릴 수 없는 일이 보인 것이다
    return prog === 'osascript' && OSA_HEAVY.test(cmd) ? run(raw) : unseen(raw)
  }
  if (prog === 'rsync' && args.some((a) => /^--(delete|del$|remove-source-files)/.test(a))) return run(raw)
  if (prog === 'glab') {
    const [sub, act] = positional(args, /^(-R|--repo)$/)
    if (VAR.test(`${sub ?? ''}${act ?? ''}`)) return unseen(raw)
    if (/^(issue|mr)$/.test(sub ?? '') && /^(create|note|comment|close|merge|approve|update|delete)$/.test(act ?? '')) return run(raw)
    if (sub === 'release' && /^(create|upload|delete)$/.test(act ?? '')) return run(raw)
    if (sub === 'api' && args.some((a) => /^(-f|-F|--field|--raw-field|--input|-X|--method)(=|$)|^-[fFX]./.test(a))) return run(raw)
  }
  // 표준 입력을 읽는 셸(| sh · bash <<'E' · bash -s): 먹인 글이 줄에 적혀 있으면 heavyPieces 가 마저 보고, 아니면 모른다
  if (SHELLS.has(prog)) return !args.includes('-c') && (args.includes('-s') || args.some((a) => a.startsWith('<<<')) || !positional(redirectsRemoved(args), /^-[oO]$/).filter((x) => !/^\d*[<>]/.test(x)).length) ? { ...unseen(raw), fed: true } : undefined
  if (prog === 'ssh') {
    const p = positional(args, /^-[BbcDEeFIiJLlmOopQRSWw]$/)
    const remote = p.slice(1).join(' ')
    if (remote && depth >= DEPTH) return run(raw) // 더 깊이 이어 부르면 보지 못한다: 흔한 꼴이 아니라 문장을 그대로 둔다
    const there = remote ? heavyPieces(remote, { del: true, send: true }, depth + 1) : []
    return there.some((p) => !p.unseen) ? run(raw) : there.length ? { ...unseen(raw), ...(there.some((p) => p.fed) && { fed: true as const }) } : undefined
  }
  if (prog === 'gh') {
    // 하위 명령 둘만 본다: 그 뒤의 낱말(본문 -b "…")은 보지 않는다
    const p = positional(args, /^(-R|--repo)$/)
    const [sub, act] = [p[0], p[1]]
    if (VAR.test(`${sub ?? ''}${act ?? ''}`)) return unseen(raw)
    // 켠 옵션: --x, --x=값(false · 0 이 아니면), 묶은 짧은 옵션(-sd)
    const on = (long: string, short?: string) => args.some((a) => a === long || (a.startsWith(`${long}=`) && !/^(false|0)$/i.test(a.slice(long.length + 1))) || (!!short && new RegExp(`^-[a-zA-Z]*${short}`).test(a)))
    if ((sub === 'workflow' && act === 'run') || act === 'delete' || (sub === 'repo' && act === 'archive')) return run(raw)
    if (/^(issue|release|gist|discussion)$/.test(sub ?? '') && act && !/^(view|list|status|download|clone)$/.test(act)) return run(raw)
    if (sub === 'pr' && (/^(comment|review|edit)$/.test(act ?? '') || (/^(close|merge)$/.test(act ?? '') && on('--delete-branch', 'd')))) return run(raw)
    if (sub === 'repo' && act === 'sync' && on('--force')) return run(raw)
    if (sub === 'repo' && (act === 'delete' || (act === 'create' && on('--public')) || ((act === 'create' || act === 'edit') && args.some((a, i) => /^--visibility=public$/i.test(a) || (a === '--visibility' && /^public$/i.test(args[i + 1] ?? '')))))) return run(raw)
    if (sub === 'api') {
      // 분명한 GET 만 가볍다: graphql · 필드 · 입력 · GET 아닌 메서드는 쓸 수 있다
      if (act === 'graphql' || args.some((a) => /^(-f|-F|--field|--raw-field|--input)(=|$)|^-[fF]./.test(a))) return run(raw)
      const m = args.map((a, i) => (/^(-X|--method)$/.test(a) ? args[i + 1] : /^(?:-X|--method=)(.+)$/.exec(a)?.[1])).find(Boolean)
      return m && m.toUpperCase() !== 'GET' ? run(raw) : undefined
    }
    return undefined
  }
  if (MAILERS.has(prog)) return run(raw)
  // osascript: 메일 · 메시지 · 보내기 · 지우기를 말하면 되돌릴 수 없는 일, 글을 파일 · 표준 입력에서 읽어 모르면 읽지 못한 것
  if (prog === 'osascript') return OSA_HEAVY.test(args.includes('-e') ? args.join(' ') : cmd) ? run(raw) : args.includes('-e') ? undefined : unseen(raw)
  if (/^(curl|wget|http|https|xh|xhs)$/.test(prog)) {
    // 설정 파일 · 프록시 · 이름 풀이를 바꾸면 어디로 무엇을 보내는지 모른다
    if (args.some((a) => /^(--config|--proxy|--preproxy|--socks\w*|--resolve|--connect-to)(=|$)/.test(a) || /^-[a-zA-Z]*[Kx]/.test(a))) return run(raw)
    const urls = args.filter((a) => !a.startsWith('-') && (URLISH.test(a) || LOCAL_URL.test(a)))
    if (urls.some((u) => SEND_URL.test(u))) return run(raw)
    // 앱 자신에게 허락 · 중앙의 답을 보내는 부름: localhost 예외로 「친 문장」을 꾸미지 못하게
    if (sends(prog, args) && urls.some((u) => /\/api\/agent-chats\/.*\/answer|agent-central/i.test(u))) return run(raw)
    // 몸을 싣는 부름은 이 컴퓨터(localhost)로만 가는 것이 분명할 때만 가볍다
    if (sends(prog, args) && (/[$`]/.test(raw) || !urls.length || urls.some((u) => !LOCAL_URL.test(u)) || args.some((a) => a === '--location' || /^-[a-zA-Z]*L/.test(a)))) return run(raw)
  }
  return undefined
}

/** 셸 주석(따옴표 밖의 낱말 첫머리 #부터 줄 끝까지)과 줄 잇기를 뗀다 */
function commentsRemoved(s: string): string {
  let out = '', q = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!
    // 줄 잇기(\⏎)는 작은따옴표 밖에서 지운다: git push \⏎--force 가 한 줄이 된다
    if (ch === '\\' && s[i + 1] === '\n' && q !== "'") { i++; continue }
    if (q) { if (ch === q) q = ''; else if (ch === '\\' && q === '"') { out += ch + (s[i + 1] ?? ''); i++; continue } out += ch; continue }
    if (ch === '\\') { out += ch + (s[i + 1] ?? ''); i++; continue }
    if (ch === "'" || ch === '"') q = ch
    else if (ch === '#' && (i === 0 || /[\s;&|()]/.test(s[i - 1]!))) { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue }
    out += ch
  }
  return out
}

const WHERE = { cwd: os.homedir(), home: os.homedir(), inside: () => true }
/**
 * 지우는 조각의 대상: rm 꼴이면 그 경로 전부 「a.md b.md 삭제」(줄이지 않는다), 아니면 그 조각 「git reset --hard 실행」.
 * 경로에 변수 · 치환이 있거나, 줄이 자리를 옮기는데(cd · pushd) 상대 경로면 무엇을 지우는지 경로만으로 말하지 못한다: 적힌 조각 그대로 「rm "$D"/a.md 실행」
 */
function deletePiece(w0: string[], raw: string, moved: boolean): Piece | undefined {
  const w = redirectsRemoved(w0)
  if (commandKind(w.map(shown).join(' '), WHERE) !== 'delete') return undefined
  if (!DELETES.has(base(w[0]))) return { ...run(raw), ...((SHELLS.has(base(w[0])) || base(w[0]) === 'eval') && { wrap: true as const }) }
  const at = w.indexOf('--')
  const words = w.slice(1).filter((a, i) => (at >= 0 && i + 1 > at) || !a.startsWith('-')).filter((a) => a !== '--')
  if (!words.length) return run(raw)
  if (words.some((x) => /[$`]/.test(x) || (moved && !x.startsWith('/')))) return run(raw)
  // 셸이 펼치는 이름(a*)은 따옴표로 싸지 않는다: 그 이름의 파일 하나로 읽히지 않게
  const paths = words.map((x) => (/^[\w@%+=:,./~*?[\]-]+$/.test(x) ? x : shown(x)))
  return { ko: `${paths.join(' ')} 삭제`, en: `deleting ${paths.join(' ')}` }
}

/** git 하위 명령 앞의 전역 옵션 (값 포함) */
function gitGlobals(args: string[]): string[] { let i = 0; while (i < args.length && args[i]!.startsWith('-')) i += /^-[Cc]$|^--(git-dir|work-tree|namespace|exec-path|config-env)$/.test(args[i]!) ? 2 : 1; return args.slice(0, i) }

// 셸 낱말(do · then · { · ( 등)과 함수 정의의 머리(f(){): 대상 글에서 뗀다
const KEYWORDS = /^\s*(?:(?:function\s+)?[\w.-]+\s*\(\s*\)\s*)?((do|then|else|elif|if|while|until|\{|\(|!)\s+)+/
// 이보다 많은 것은 하나하나 가리지 않고 본다 (긴 줄에서 느려지지 않게)
const MANY = 200
/** 셸에 먹인 글 가운데 줄에 적힌 것: 파이프로 넘기는 echo · printf 의 글, 히어독 본문, <<< 의 글 */
function fedTexts(cmd: string, text: string, segs: string[]): string[] {
  // 화면에 찍기만 하는 echo 는 돌리는 글이 아니다: 바로 뒤나 그 묶음({ … } · ( … )) 뒤가 파이프인 것만 본다. 조각은 줄에 나온 차례라 앞에서부터 찾아 간다(긴 줄에서도 한 번만 훑는다)
  let from = 0, back = 0
  const piped = (seg: string) => {
    let at = text.indexOf(seg, from)
    if (at < 0) { if (++back > MANY) return true; at = text.indexOf(seg) } else from = at + seg.length
    return at < 0 || /^\s*(?:;?[^{}()|]*[})]\s*)?\|(?!\|)/.test(text.slice(at + seg.length, at + seg.length + 400))
  }
  const said = segs.flatMap((seg) => {
    const next = piped(seg)
    const w = bare(shellWords(seg))
    if (!next || !/^(echo|printf)$/.test(base(w[0]))) return []
    const args = redirectsRemoved(w.slice(1)).filter((a) => !/^-[neE]+$/.test(a))
    if (base(w[0]) !== 'printf' || !/%[sbq]/.test(args[0] ?? '')) return [args.join(' ').replace(/\\n/g, '\n')]
    // printf 는 꼴 글의 %s 에 뒤의 글을 차례로 넣고, 남으면 꼴 글을 다시 쓴다
    const rest = args.slice(1)
    let out = ''
    do out += args[0]!.replace(/%[sbq]/g, () => rest.shift() ?? ''); while (rest.length)
    return [out.replace(/\\n/g, '\n')]
  })
  // 파일에 쓰기만 하는 히어독(cat > README.md <<E)은 돌리는 글이 아니다: 여는 줄에 셸 · ssh · 파이프가 있거나, 쓴 파일의 이름이 뒤에 다시 나오는(돌리는) 것만 본다
  const runs = (line: string, rest: () => string) => {
    if (/(^|[^\w.])(sh|bash|zsh|dash|ksh|fish|ssh|source|\.)(?=\s|$)|\|/.test(line)) return true
    const file = /(?:>|\btee\s(?:-a\s)?)\s*["']?([^\s"'<>|;&]+)/.exec(line)?.[1]
    return !!file && rest().includes(base(file))
  }
  // 줄마다 첫 낱말의 자리를 적어 두고 닫는 줄을 찾는다 (닫히지 않은 히어독이 많아도 한 번만 훑는다)
  const lines = cmd.split('\n'), bodies: string[] = []
  const ends = new Map<string, number[]>()
  for (let i = lines.length - 1; i >= 0; i--) { const k = lines[i]!.trimStart().split(/\s/, 1)[0]!; const at = ends.get(k); if (at) at.push(i); else ends.set(k, [i]) }
  for (let i = 0, looked = 0; i < lines.length; i++) {
    const line = lines[i]!
    let after = i
    for (const m of line.includes('<<') ? line.matchAll(/(?<!<)<<(?!<)-?[ \t]*\\?(['"]?)([\w.-]+)\1/g) : []) {
      const at = ends.get(m[2]!)
      while (at?.length && at.at(-1)! <= after) at.pop()
      if (!at?.length) continue
      const end = at.at(-1)!
      if (++looked > MANY || runs(line, () => lines.slice(end + 1).join('\n'))) bodies.push(lines.slice(after + 1, end).join('\n'))
      after = end
    }
    i = after
  }
  const strings = [...cmd.matchAll(/<<<\s*(?:\$?'([^']*)'|"((?:[^"\\]|\\.)*)"|((?:\\.|[^\s\\])+))/g)].map((m) => m[1] ?? m[2] ?? m[3]?.replace(/\\(.)/g, '$1') ?? '')
  return [...said, ...bodies, ...strings].filter(Boolean)
}
// 뒤의 명령을 돌리는 앞말 가운데 bare 가 떼지 못하는 것: 뒤 낱말 어디서든 무거운 일이 시작되면 그 조각 전부
const PREFIXES = /^(script|flock|arch|watch|busybox|xargs|command|builtin|exec|timeout|gtimeout|stdbuf|caffeinate|ionice|chrt|taskset|unbuffer|setsid|parallel|chronic|ts)$/
const LATER = /^(trap|su|watch|parallel|alias)$/
/** 앞말 뒤에서 낱말마다 뒤 전부를 다시 읽는 자리. 무거운 일을 시작할 수 있는 낱말(heavyStart)에서만 읽고, 이 뒤에서는 그런 낱말도 이만큼까지만 읽는다 (명세 132) */
const SCAN = 40
/**
 * 그 낱말에서 지우기 · 강제 올리기 · 보내기가 시작될 수 있는가 (긴 줄에서 뒤 전부를 읽을 낱말). commandKind 가 지우기로 읽는 프로그램(DELETES · git · find · fd)과
 * 안의 글을 돌리는 것(셸 · eval · env · 꾸러미 도구), 그리고 sendPiece 가 가리는 프로그램 전부다. sendPiece 는 첫머리에서 이 목록(SEND_STARTS)에 없는 프로그램을 읽지 않으므로,
 * 갈래를 더하고 목록에 더하지 않으면 짧은 줄에서도 문장이 없어 그 갈래의 시험이 바로 실패한다(긴 줄에서만 조용히 가벼워지지 않는다).
 * 지우기 쪽은 criticalHeavy.test.ts 가 core 의 프로그램 표를 돌며 짧은 줄에서 문장이면 SCAN 번째 뒤에서도 문장인지 본다. 셸이 펼치는 글이 든 낱말(r{m,x} · $X · 괄호 · 돌리기)은 무엇이 될지 몰라 읽는다. 빈칸 · 글롭 · 한글 · 이름 속 괄호가 든 파일 이름과 A=값은 프로그램 이름이 아니면 읽지 않는다
 */
const HEAVY_STARTS = new Set([...DELETES, ...SEND_STARTS, 'find', 'fd', 'fdfind', 'eval', 'env', 'uvx', 'conda'])
const PLAIN_WORD = /^(?!\()[\w@%+:,./~\s*?[\]#()\u0080-\uffff-]*$/
const PLAIN_VALUE = /^[\w./-]+=[\w@%+:,./~-]*$/
const heavyStart = (x: string) => { const b = base(x.replace(/^=/, '')); return !(PLAIN_WORD.test(x) || PLAIN_VALUE.test(x)) || HEAVY_STARTS.has(b) || INTERPRETERS.test(b) }
const DEPTH = 4

/** 줄의 무거운 조각 전부 (감싼 명령은 안의 글까지, 네 겹까지). del = 지우기도 볼지, send = 보내기 · 강제 올리기도 볼지 */
function heavyPieces(cmd: string, o0: { del: boolean; send: boolean; outside?: boolean; /** 바깥 줄이 자리를 옮겼다 (cd) */ moved?: boolean; /** 바깥 줄에 적힌 변수 값 */ vals?: Values }, depth = 0): Piece[] {
  const text = commentsRemoved(heredocBodiesRemoved(cmd))
  const out: Piece[] = []
  // 앞의 셸 낱말과, 짝 없이 남은 묶음의 닫는 괄호((cd x && rm y) 의 끝)를 뗀다
  const segs = shellSegments(text).map((seg) => seg.replace(KEYWORDS, '')).map((seg) => (/[^\\]\)\s*$/.test(seg) && seg.split(')').length > seg.split('(').length ? seg.replace(/\)\s*$/, '') : seg))
  // 줄 어디든 GIT_* · *_proxy 대입(export 포함)이 있으면 그 줄의 git · 웹 부름은 무엇을 하는지 모른다
  const gitEnv = /(^|[\s;&|(])GIT_\w*=/.test(text), proxyEnv = /(^|[\s;&|(])\w*_proxy=/i.test(text)
  const moved = !!o0.moved || segs.some((seg) => /^(cd|pushd|popd)$/.test(bare(shellWords(seg))[0] ?? ''))
  const vals = writtenValues(text, segs, o0.vals)
  const o = { ...o0, moved, vals }
  for (const seg of segs) {
    const raw = shellWords(seg)
    // 꾸러미 도구(npx · pnpm exec …)를 떼어 읽고, 떼지 않고도(명세 57 전) 읽는다: npx lerna publish 의 publish 는 도구 쪽에서 보인다 (명세 57 셋째 검토)
    const bares = [bare(raw), bare(raw, false)].filter((w, i, a) => i === 0 || w.join('\0') !== a[0]!.join('\0'))
    const both = bares.map((w) => piecesOf(seg, raw, w)).filter((p) => p !== undefined)
    const found = both.find((p) => !p.unseen) ?? both[0]
    // 변수인 명령 낱말 · 중괄호 · git 설정 때문에 읽지 못했어도 강제 올리기가 글자로 적혀 있으면 그것이 대상이다
    if (found) out.push(found.unseen && !found.fed && forcedPush(seg, vals) ? run(seg) : found)
  }
  function piecesOf(seg: string, raw: string[], w: string[]): Piece | undefined {
    if (!w.length) return undefined
    const prog = base(w[0])
    // sudo · doas 로 올린 줄은 판정이 실행으로 보았어도 지우기를 본다 (임시 파일 치우기는 올리지 않는다)
    const lifted = raw.some((x) => /^(sudo|doas)$/.test(base(x)))
    const one = (ws: string[], del: boolean) => (del ? deletePiece(ws, seg, moved) : undefined) ?? (o.send ? sendPiece(ws, seg, depth, !!o.outside, cmd) : undefined)
    const piece = one(w, o.del || lifted)
    if (piece && !piece.unseen) return piece
    const unknown = /[$`]/.test(w[0]!)
    // 변수가 앞말일 수 있다($SUDO rm …): 뒤 낱말에서 지우기 · 보내기가 시작되면 그것이 대상이다
    if (unknown && (w[1] === 'publish' || w.slice(1, 40).some((x, i) => /^[\w./-]+$/.test(x) && one(bare(w.slice(i + 1)), true)?.unseen === undefined && one(bare(w.slice(i + 1)), true)))) return run(seg)
    // 변수인 명령 낱말($G push) · git -c(별칭 · 설정) · 떼고도 남은 sudo · GIT_* · 프록시 대입: 보이는 되돌릴 수 없는 일이 없어도 무엇을 하는지 모른다
    if (/[$`]/.test(w[0]!) || (prog === 'git' && (gitEnv || gitGlobals(w.slice(1)).some((g) => g === '-c' || g.startsWith('--config-env')))) || (proxyEnv && /^(curl|wget|http|https|xh|xhs|git)$/.test(prog))) return unseen(seg)
    // 판정은 앞말 뒤의 지우기를 모를 수 있다: 앞말(· 떼고도 남은 sudo) 뒤에서는 지우기도 본다
    const sudo = /^(sudo|doas)$/.test(prog)
    if (!PREFIXES.test(prog) && !sudo) return piece
    // 낱말마다 그 뒤 전부를 다시 읽으면 인자가 수천인 xargs 줄에서 낱말 수의 제곱만큼 걸린다 (명세 131). 지우기 · 보내기를 시작할 수 있는
    // 낱말(heavyStart)에서만 뒤 전부를 읽는다: 그 밖의 낱말에서는 읽어도 나오는 것이 없어 판정이 같다 (명세 132).
    // 그런 낱말이 SCAN 번째 뒤에 SCAN 개를 넘으면 서버가 멈추지 않게 가리지 않고 문장을 받는다
    let unreadAfter = false
    for (let k = 1, starts = 0; k < w.length; k++) {
      if (/^(sudo|doas)$/.test(base(w[k])) || !heavyStart(w[k]!)) continue
      if (k > SCAN && ++starts > SCAN) return run(seg)
      const p = one(bare(w.slice(k)), true)
      if (p && !p.unseen) return run(seg)
      if (p) unreadAfter = true
    }
    return piece ?? (unreadAfter || sudo ? unseen(seg) : undefined)
  }
  // 따옴표 속 글을 나중에 돌리는 명령(trap · su -c · watch …): 읽지 못한 · 외부 카드에서만 그 글도 본다
  const later = o.outside ? segs.flatMap((seg) => { const w = bare(shellWords(seg)); return LATER.test(base(w[0])) ? w.slice(1).filter((a) => /\s/.test(a)).map((a) => (base(w[0]) === 'alias' ? a.replace(/^[^\s=]+=/, '') : a)) : [] }) : []
  const inner = [...wrappedTexts(text), ...later]
  if (depth < DEPTH) {
    const within = inner.flatMap((t) => heavyPieces(t, o, depth + 1))
    if (within.some((p) => !p.unseen)) out.splice(0, out.length, ...out.filter((p) => !p.wrap))
    // 조각이 통째로 이미 대상이면(find -exec rm …) 그 조각 안의 것을 겹쳐 적지 않는다. 글자가 겹치는 다른 대상(x.md 와 x)은 빼지 않는다
    const covered = new Set(within.length ? out.filter((p) => !p.unseen && p.ko.endsWith(' 실행')).flatMap((p) => wrappedTexts(p.ko.slice(0, -3)).flatMap((t) => heavyPieces(t, o, depth + 1))).map((p) => p.ko) : [])
    out.push(...within.filter((p) => p.unseen || !covered.has(p.ko)))
    // 셸에 먹인 글: 안의 지우기 · 보내기가 보이면 그것이 대상이다. 히어독 · echo 의 글을 돌리는 것이 분명할 때만 본다
    if (out.some((p) => p.fed)) for (const t of fedTexts(cmd, text, segs)) out.push(...heavyPieces(t, { del: true, send: true, moved, vals }, depth + 1))
  } else if (inner.length || out.some((p) => p.fed)) out.push(run(text)) // 더 깊이 감싼 글은 보지 못한다: 흔한 꼴이 아니라 문장을 그대로 둔다
  return out
}

/** 다른 MCP 서버의 보내는 · 지우는 도구 (앱의 도구는 이름에 mcp__ 가 없다). __ 로 나뉜 조각마다, sendMessage 같은 낙타 꼴 · 하이픈도 본다. 일정 만들기(create_event)는 보내기로 보지 않는다 */
const SEND_TOOL = /(^|_)(send|reply|forward|publish|post|share|invite|tweet|email|comment)(_|$)|(^|_)schedule_(message|email|post|tweet)|(^|_)(create_issue|create_gist|create_release|submit_review|respond_to_event)(_|$)/
const DELETE_TOOL = /(^|_)(delete|trash|remove|destroy|purge|erase|wipe)(_|$)/
const mcpParts = (tool: string) => (tool.startsWith('mcp__') ? tool.split('__').slice(1).map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/-/g, '_').toLowerCase()) : [])
const sendTool = (tool: string) => mcpParts(tool).some((part) => SEND_TOOL.test(part) || DELETE_TOOL.test(part))

/**
 * 묻는 카드의 무게. cmd = Bash 카드의 명령 전문(요약은 잘렸을 수 있다), unread = 읽지 못한 명령 카드.
 * - heavy: 지우기 · 강제 올리기 · 남에게 보내기가 보이면 그 조각들만 「A 삭제, B 실행」으로 이은 대상. 명령 전문은 넣지 않고, 조각은 자르지 않는다. 감싼 명령 안에서 찾은 것도 그 조각이다
 * - unread: 앱이 읽지 못한 부분이 있다 (12/23 사용자 결정: 읽지 못했을 뿐이면 문장 없이 한 번 누른다. 사용자만 답하고 「늘」은 없다). 실행 카드도 같다 (12/24, 명세 132)
 * 읽기 · 웹 보기 · 편집 · 실행 카드는 보내기 조각만 본다(낱말로 보므로 grep "npm publish" · 커밋 글 · README 히어독은 걸리지 않는다). 읽지 못한 명령 카드는 지우기도 본다
 */
export interface CardWeight { heavy?: HeavyTarget; unread?: true }
type Weighed = { tool: string; summary: string; does?: string | undefined; plan?: string | undefined; cmd?: string | undefined; unread?: boolean | undefined }
export const heavyOf = (a: Weighed): HeavyTarget | undefined => weighCard(a).heavy
export function weighCard(a: Weighed): CardWeight {
  if (a.plan !== undefined) return {}
  const cmd = a.tool === 'Bash' ? (a.cmd ?? a.summary) : undefined
  if (!cmd) {
    if (a.does === 'delete') return { heavy: { ko: `${flat(a.summary)} 삭제`, en: `deleting ${flat(a.summary)}` } }
    // 대상은 서버 이름까지 든 도구 이름 전부 (mcp__slack__send_message 호출)
    if (sendTool(a.tool)) return { heavy: { ko: `${a.tool} 호출`, en: `calling ${a.tool}` } }
    return {}
  }
  // 읽기 · 웹 보기 · 편집 카드는 판정이 지우기가 아니라고 본 줄이라 보내기만 본다(낱말로 보므로 찾는 글 · 커밋 글 · 히어독 본문은 걸리지 않는다: echo > f && mail … 은 걸린다).
  // 하는 일이 정해진 실행 카드도 지우기는 보지 않는다(방금 쓴 임시 파일을 치우는 rm 포함, chat-cleanup.ts)
  const sendOnly = !a.unread && (a.does === 'read' || a.does === 'web' || a.does === 'edit' || a.does === 'run')
  const pieces = heavyPieces(cmd, { del: !sendOnly, send: true, outside: !!a.unread || a.does === 'outside' || a.does === undefined })
  const seen = pieces.filter((p, i) => !p.unseen && pieces.findIndex((q) => !q.unseen && q.ko === p.ko) === i)
  const unread = (a.unread || pieces.some((p) => p.unseen)) && { unread: true as const }
  const target = (ps: Piece[]): HeavyTarget => ({ ko: ps.map((p) => p.ko).join(', '), en: ps.map((p) => p.en).join(', ') })
  if (seen.length) return { heavy: target(seen), ...unread }
  // 판정은 지우기라는데 조각을 찾지 못한 줄만 명령 전문이 대상이다
  if (a.does === 'delete') return { heavy: target([run(cmd)]), ...unread }
  // 실행 카드에 읽지 못한 곳이 있으면 「읽지 못한 명령」 카드로 잰다 (명세 132): 지우기도 보고, 보이는 무거운 일이 없으면 문장이 없다
  if (unread && a.does === 'run' && !a.unread) return weighCard({ ...a, unread: true })
  // 읽지 못한 명령 카드 · 외부 카드 · 실행 카드는 사용자만 답하고 「늘」이 없어 문장 없이도 된다(unreadShape가 그 꼴로 만든다). 그 밖의 카드(읽기 · 편집 · 비밀 …)는
  // 문장이 중앙의 답과 「늘」을 막던 유일한 막이라 문장을 두되, 명령 전문이 아니라 읽지 못한 조각만 대상으로 한다
  if (unread && !a.unread && a.does !== 'outside') return { heavy: target(pieces), ...unread }
  return { ...unread }
}

/**
 * 문장 없이 한 번 누르는 외부 · 실행 카드에 읽지 못한 곳이 있으면 「읽지 못한 명령」 카드의 꼴로 만든다 (12/23 둘째 독립 검토): 카드의 물음 · 까닭(web askReason.ts)과
 * 중앙의 답을 막는 판정(criticalCard)이 같은 함수(core unreadAsk)로 이 꼴을 본다. 합치기 · 비밀처럼 더 또렷한 까닭이 있는 카드는 그 까닭을 그대로 둔다(그것도 사용자만 답한다)
 */
export const unreadShape = (a: { does?: string | undefined; critical?: string | undefined }, w: CardWeight): { does: 'run'; once: true; critical: 'outside' } | Record<string, never> =>
  w.unread && !w.heavy && (a.does === 'outside' || a.does === 'run') && (!a.critical || ['none', 'outside', 'delete'].includes(a.critical)) ? { does: 'run', once: true, critical: 'outside' } : {}

/** 옛 카드의 명령 전문 (물을 때 적어 둔 열쇠에서. 열쇠에 명령이 없으면 undefined) */
export const keyCommand = (key: string): string | undefined => /^(?:delete|outside|Bash|unread|secret|bypass):([\s\S]*)$/.exec(key)?.[1]
