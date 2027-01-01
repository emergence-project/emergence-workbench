import { t } from './i18n'

const KO = '이 대화의 질문', EN = 'the question in this conversation'

/** 「내 차례」 카드에서 답할 때 함께 붙는 물음의 출처 (2027-01-01). 에이전트에게는 「고른 글이 어디서 왔나」로 간다 */
export const ASKED_FROM = () => t(KO, EN)

/** 그 출처인가: 대화에는 보낼 때의 언어로 남으므로 지금 언어와 상관없이 두 글을 모두 알아본다. 보낸 말풍선의 칩은 이 출처면 「고른 글」을 앞에 적지 않는다 */
export const isAskedFrom = (ref: string): boolean => ref === KO || ref === EN
