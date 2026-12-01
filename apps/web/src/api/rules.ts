// ---------- 규칙과 실험 (docs/rules/registry.json + 잰 값 + 사용자 답, 서버 routes/rules.ts) ----------
import { json, req, send } from './http'
import type { RuleAnswer, RulesView } from '@rw/core/contract/rules'

export type { RuleEntry, RuleRow, RulesView } from '@rw/core/contract/rules'

export const rulesView = () => req('/api/rules').then((r) => json<RulesView>(r))
/** 답한다. 결정을 기다리는 줄(verdict ask): 진행 = 제안대로, 그대로 = 두기. 다시 볼 날이 된 실험 줄: 그대로 = 두기, 나중에 = 14일 뒤 다시 알림 */
export const answerRule = (id: string, answer: RuleAnswer['answer']) => req('/api/rules/answer', send('PUT', { id, answer })).then((r) => json<RulesView>(r))
