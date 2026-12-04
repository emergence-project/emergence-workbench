/** 크리티컬한 허락 목록: 중앙의 chat_answer 거르기(agentKid criticalOf)와 자동 모드의 명령 판정(agentPolicy)이 함께 쓴다 (centralBrief.ts에서 나눔) */
import { touchesSecret, wrappedTexts } from '@rw/core'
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
  { key: 'notes', ko: '연구 노트 · 개념 노트 변경 확정', en: 'changing research or concept notes', re: /edit_note|new_note|edit_concept|edit_review/i },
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
/** 앱 고치기 대화가 보호 경로를 고치는 카드 (12/4 D3, agentPolicy.ts protectedAsk): 까닭 칸은 지우기 · 덮어쓰기이고 이름만 따로 적는다 (계약의 까닭 목록을 늘리지 않는다) */
export const PROTECTED_WHY: CriticalWhy = { key: 'delete', ko: '보호 경로 고치기', en: 'changing a protected path' }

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
  // 읽지 못한 명령 (12/2): 실행 카드 가운데 「늘」 없이 크리티컬인 것은 이것뿐이다 (다른 외부 카드는 does가 outside). 줄의 낱말로 더 구체적인 까닭(main에 푸시 등)이 있으면 그 이름
  if (a.does === 'run' && a.once && a.critical === 'outside') return criticalCard({ ...a, critical: undefined }, rid) ?? UNREAD_WHY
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
