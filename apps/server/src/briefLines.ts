/**
 * 앱이 대화에 넣는 안내의 줄 (명세 133 PR 3): 줄마다 어느 묶음인지, 어떤 때만 붙는지를 함께 적는다.
 * 안내(agentPrompts.ts · centralBrief.ts)는 이 줄들을 이어 만들고, 앱 문서 › 에이전트 지침은 같은 줄을 묶음으로 보인다(agentEnvironments.ts). 화면용 사본은 없다.
 */
import type { BriefGroup, BriefWhen } from '@rw/core/contract/agentEnvironments'

export interface BriefLine { group: BriefGroup; text: string; /** 늘 붙는 줄이 아니면, 붙는 때 */ when?: BriefWhen }

/** 한 묶음의 줄들 */
export const lines = (group: BriefGroup, ...texts: string[]): BriefLine[] => texts.map((text) => ({ group, text }))
/** 어떤 때만 붙는 줄들 */
export const linesWhen = (when: BriefWhen, group: BriefGroup, ...texts: string[]): BriefLine[] => texts.map((text) => ({ group, text, when }))
/** 에이전트가 받는 글: 줄을 차례대로 잇는다 */
export const briefText = (all: readonly BriefLine[]): string => all.map((l) => l.text).join('\n')
