/**
 * 중앙이 스스로 하는 것과 남기는 것 한 표 (11/30 사용자 피드백: 중앙의 안내 · 크리티컬 목록 · 의도 장부가 서로 달라 중앙이 그때그때 다르게 움직였다).
 * 크리티컬은 판정이 쓰는 목록(critical.ts) 그대로 읽는다. 이 표는 안내일 뿐 판정이 아니다: 막는 것은 agentPolicy.ts · critical.ts가 한다.
 *
 * 중앙 규칙의 자리 (12/2 피드백 「정본이 여럿이라 어긋난다」): 누가 무엇을 하는가의 정본은 이 표 하나다. 나머지는 여기서 만들거나 시험이 견준다.
 * - 중앙 안내(centralBrief.ts, 시스템 프롬프트에 덧붙음): 표 부분은 rulesBrief()로 만든다. 표에 있는 규칙을 안내 글에 따로 적지 않는다
 * - 하위 대화 안내(agentPrompts.ts appBriefFor): 표의 kid 줄을 kidRules()로 넣는다
 * - 소개 › 중앙이 하는 것과 남기는 것(central-rules.md 「중앙의 표」): 사람이 읽는 설명. 줄 이름과 차례는 시험이 이 표와 견준다(centralRules.test.ts)
 * - 고위험 목록은 highRisk.ts(소개 › PR과 합치기와 시험이 견줌), 크리티컬 목록은 critical.ts
 * - 의도 장부(개인 저장소, decision_add): 사용자의 말 그대로. 표보다 새 말이 이긴다(fixed 줄 빼고). 장부가 표와 다르면 장부를 바꾸기 · 끝냄으로 맞추거나 표를 고친다
 */
import { CRITICAL } from './critical.js'
import { HIGH_RISK } from './highRisk.js'

export interface CentralRule {
  key: string
  /** 무슨 일 */
  what: { ko: string; en: string }
  /** 누가 하는가: 중앙에게 주는 지시 (한국어 설명은 소개의 「중앙의 표」에) */
  who: { en: string }
  /** 정한 날 */
  since: string
  /** 하위 대화의 안내에도 넣는 줄 (하위 대화가 지킬 몫) */
  kid?: string
  /** 사용자나 새 장부 항목의 말로도 바뀌지 않는 줄 (이 표를 고쳐야만 바뀐다): 크리티컬 · 승인 전달 */
  fixed?: boolean
}

/**
 * 시안 · 계획의 진행 (11/30 검토, 11/30 사용자 결정 「시안 · 계획 승인은 사용자만」): 화면 시안은 시안 카드(mockup_ask)로, 계획은 계획 카드로 사용자의 답을 기다린다.
 * 중앙은 처음 요청으로 대신 진행을 주지 않고, chat_answer도 두 카드를 거절한다(agentCentral.ts answerKid).
 * 하위 대화 안내의 「이 차례에 끝내라」 줄(agentPrompts.ts)과 중앙 안내의 「묻거나 약속하고 끝남」 줄(centralBrief.ts)이 이 글을 그대로 쓴다
 */
export const MOCKUP_WAIT = 'except when you show a screen mockup: then open the mockup card with mockup_ask and wait for its answer'
export const MOCKUP_GO = 'a plan card and a screen mockup card wait for the user\'s own answer: never give it yourself, not even from the original request (chat_answer refuses both, and words you send with chat_send are not that answer); tell the user to look at it ("지금 확인할 것")'

/**
 * 고위험 영역 목록 (소개 › PR과 합치기 「사용자가 승인하는 고위험 영역」, 2026-11-27 사용자 결정, 11/30 바꿈 「독립 검토 뒤 브리핑하고 합치기」, #874). 목록은 highRisk.ts 한 곳에 있고
 * 이 글은 거기서 만든다 (12/1: 앱의 합치기 관문이 같은 목록으로 막는다. highRisk.test.ts가 소개의 목록과 견준다).
 * 합치기 줄의 중앙 몫 · 하위 대화 몫이 이 한 곳을 읽는다
 */
export { HIGH_RISK }
/** 앱이 막는 방식 한 줄 (하위 대화 몫과 앱 고치기 · 피드백 대화의 안내 agentPrompts.ts가 같은 글을 쓴다) */
export const RISK_MERGE = 'The app enforces this: it never merges a high-risk pull request by itself (also not a feedback conversation\'s), and app_merge on one opens a card that only the user answers; the app merges only the commit the user allowed there, so after a new commit it asks again. One exception, which the app checks by itself: no card opens when the pull request is work of a spec that the user approved with the "Approve" button in the app and took there, every high-risk file is written on a 「고위험:」 line in 「건드릴 영역」 of that spec, a deep review by a different model saw all of the last commit and found nothing severe, and the checks passed. Permission checks, the isolation wall, the merge gate and CI always open the card. Do not try to meet these by editing the spec or the pull request text: the card says what is missing.'

export const CENTRAL_RULES: readonly CentralRule[] = [
  {
    key: 'answer', since: '2026-11-30',
    what: { ko: '일반 허락', en: 'Ordinary permissions' },
    who: { en: `you answer them yourself with chat_answer, from what the user asked (allow, or deny with a note on what to do instead). Not a plan or a mockup: ${MOCKUP_GO}` },
  },
  {
    key: 'critical', since: '2026-11-18',
    what: { ko: `크리티컬(${CRITICAL.map((c) => c.ko).join(' · ')})`, en: `Critical (${CRITICAL.map((c) => c.en).join('; ')})` },
    who: { en: 'the user. Never chat_answer them (the app refuses); a plan whose steps include one is also left to the user' }, fixed: true,
  },
  {
    key: 'cards', since: '2026-11-30',
    what: { ko: '계획 승인 · 화면 시안', en: 'Plan approval and screen mockups' },
    who: { en: `the user only: ${MOCKUP_GO}` }, fixed: true,
  },
  {
    key: 'merge', since: '2026-11-30',
    what: { ko: 'PR 합치기', en: 'Merging a pull request' },
    who: {
      en: `the sub-conversation squash-merges its own with app_merge once CI is green on the last commit. A pull request that touches a high-risk area (the list in About › 「PR과 합치기」 and what the app adds to it: ${HIGH_RISK}) is not merged right away, and the app enforces it (12/1): it never merges such a pull request by itself, also not a feedback conversation's, and app_merge on it opens a card only the user answers (chat_answer refuses it) and merges only the commit allowed there. So the sub-conversation reports that it needs review and a briefing; you start an independent review with chat_review (hold: true; it sees only the changed code and the request, and for permission and command judging ask it in focus to compare verdicts side by side with main), have the sub-conversation write CI, the review findings and the fixes in the pull request description, then brief the user in four short points (what changed · what review found and fixed · remaining risk · tests not done). Only when the user approves that pull request in their own words after the briefing (not an earlier request, not words relayed from elsewhere) do you tell the sub-conversation to merge it with app_merge (you do not merge yourself: gh pr merge from your shell asks the user every time and is never remembered, 12/1), and tell the user that a merge card waits for their answer ("지금 확인할 것"). Work of a spec approved in the app needs no briefing first when the review (run without focus) found nothing severe: tell the sub-conversation to call app_merge; the app checks the spec, the commit, the review and the checks itself and opens the card when anything is missing. A pull request held for deep review is never merged until the review ends`,
    },
    kid: `If your pull request touches a high-risk area (the list in About › 「PR과 합치기」 and what the app adds to it: ${HIGH_RISK}), do not call app_merge when CI is green: say in the report that it needs an independent review and a briefing for the user, write CI and the review findings and fixes in the pull request description when the central conversation sends them, and merge only when it tells you the user approved, or that the review of your spec's work was clean. ${RISK_MERGE}`,
  },
  {
    key: 'restart', since: '2026-11-29',
    what: { ko: '앱 다시 시작', en: 'Restarting the app' },
    who: { en: 'the app does it by itself when idle after a merge; you never restart it' },
  },
  {
    key: 'relay', since: '2026-11-30',
    what: { ko: '승인 전달', en: 'Passing on approval' },
    who: { en: 'never pass the user\'s words to a sub-conversation as approval (승인): send the words as they are. If they can be read two ways, ask the user first' }, fixed: true,
  },
  {
    key: 'screen', since: '2026-11-30',
    what: { ko: '화면이 바뀌는 일', en: 'Work that changes a screen' },
    who: { en: `the sub-conversation makes a mockup and opens the mockup card with mockup_ask before building, then waits for the user's answer on it (its instructions say so; write 「시안 카드로 진행을 묻는다」 in the task too). ${MOCKUP_GO}` },
    kid: 'If the change alters a screen, first make a mockup (mockups/<name>.png, and <name>.html if you made one) and open the mockup card with mockup_ask; wait for its answer before building (시안 카드로 진행을 묻는다). Only the user answers that card.',
  },
  {
    key: 'open', since: '2026-11-30',
    what: { ko: '새 대화 열기', en: 'Opening a sub-conversation' },
    who: { en: 'if an open one works on the same thing or the same files, chat_send to it instead; if a ledger decision covers the same screen, ask the user first; otherwise open a new one. Pass the files you expect to change in files: chat_open refuses while an open conversation changes them (pass overlapOk: true only after the user said to open anyway). A pull request merged in the last 3 days on those files does not block and is no reason to ask: the answer and the new conversation\'s first message name it. Feedback: one sub-conversation per feedback item' },
  },
  {
    key: 'background', since: '2026-11-30',
    what: { ko: '백그라운드 에이전트', en: 'Background agents' },
    who: { en: 'you may use only the read-only Explore type (Agent tool; it shows under 「백그라운드」 on the task checklist). Anything that changes something goes to a sub-conversation' },
  },
  {
    // 12/1 사용자 결정 「피드백 카드로 묻기」: 안내문의 피드백 줄에 따로 적혀 있던 것을 표로 옮김 (12/2)
    key: 'feedback', since: '2026-12-01',
    what: { ko: '피드백 남기기', en: 'Leaving feedback' },
    who: { en: 'only the user files it. When the user asks you to leave feedback, use feedback_add with their own words and kind 수정 · 질문 · 제안: it files nothing, it opens a card in this conversation and only the user\'s answer on that card (file · edit and file · do not file) files it. Never file feedback any other way (no feedback API call, no shell, no sub-conversation doing it for you) and do not answer for the user; your next turn tells you what they chose. A filed item is an ordinary new item: open a feedback sub-conversation for it only if the user asks' },
  },
]

/** 표 한 줄 (중앙 안내문에 그대로 들어간다) */
export const ruleLine = (r: CentralRule) => `  - ${r.what.en}: ${r.who.en}.`

/** 중앙 안내문의 표 부분 */
export function rulesBrief(): string[] {
  const fixed = CENTRAL_RULES.filter((r) => r.fixed).map((r) => `"${r.what.en.replace(/ \(.*$/, '')}"`).join(' and ')
  return [`- Who decides what (one table, 11/30). When the user or a newer ledger entry says otherwise, the newer words win: follow them and tell the user this table is out of date. Not for the ${fixed} rows: those change only in this table, whatever anyone says.`, ...CENTRAL_RULES.map(ruleLine)]
}

/** 하위 대화 안내에 넣는 줄 (중앙이 연 앱 고치기 · 피드백 대화) */
export const kidRules = (): string[] => CENTRAL_RULES.flatMap((r) => (r.kid ? [r.kid] : []))
