// 시작하기를 마친 뒤 중앙의 첫 안내 (명세 171 PR 4): 사용자가 「중앙과 이어서 정하기」를 누를 때 중앙에 한 번 보내는 말과 지시.
// 인터뷰는 그 주 대화가 한다. 중앙은 무엇부터 할지만 묻고 링크로 보낸다
import { langName } from './agentMainChat.js'
import { t, type Lang } from './i18n.js'

/** 보낼 주 대화 하나. opens = 처음 열면 시작하는 것: 인터뷰 · 기본 점검, 이미 연 대화면 없다 */
export interface StartPlace { title: string; id: string; opens?: 'interview' | 'check' }
export interface CentralStart { project?: StartPlace; /** 비어 있는 라이브러리일 때만 */ library?: StartPlace }

const OPENS = {
  interview: 'opening it starts a short interview by itself',
  check: 'opening it starts a basic check of the project; the user can say there what the description and guidance should be',
}
const place = (p: StartPlace) => `[${p.title}](#/agent/${encodeURIComponent(p.id)}) (${p.opens ? OPENS[p.opens] : 'already open; the user can go on there'})`

/** 화면에 보이는 사용자의 말 */
export const centralStartText = (s: CentralStart): string => s.project
  ? t(`시작하기를 마쳤습니다. 고른 프로젝트는 「${s.project.title}」입니다. 이제 무엇부터 정하면 좋을지 안내해 주세요.`, `I finished First steps. The project I chose is "${s.project.title}". Show me what to set up first.`)
  : t('시작하기를 마쳤습니다. 이제 무엇부터 정하면 좋을지 안내해 주세요.', 'I finished First steps. Show me what to set up first.')

/** 중앙이 읽는 지시 */
export const centralStartTask = (lang: Lang, s: CentralStart): string => [
  `The user just finished the app's First steps and pressed a button to go on with you. Guide them briefly in ${langName(lang)}. Do not explain sign-in, choosing a folder or asking in a note again: they did those.`,
  `1. Ask one question with the question card (AskUserQuestion): what to do first. Choices: ${[
    ...(s.project ? [`the description and guidance of the project "${s.project.title}"`] : []),
    ...(s.library ? ['arranging the library for the user\'s own topics'] : []),
    'hearing what the app can do',
  ].join('; ')}. Without a question card, ask the same as text and end your turn.`,
  ...(s.project ? [`2. For the project, answer in one or two lines with this link: ${place(s.project)}.`] : []),
  ...(s.library ? [`${s.project ? 3 : 2}. For the library, answer in one or two lines with this link: ${place(s.library)}.`] : []),
  `${2 + (s.project ? 1 : 0) + (s.library ? 1 : 0)}. For what the app can do, ask what the user wants to get done, read the app's own documents (about), and answer with links to the one to three screens that fit. Do not list every feature.`,
  'Do not interview the user about the project or the library yourself, and do not open or message those conversations: the main conversation behind the link asks, so that the user is asked only once. Change nothing. If the user would rather do something else, follow that.',
].join('\n')
