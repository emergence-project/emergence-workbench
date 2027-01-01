// 노력의 짧은 이름 (대화 기본 설정의 고르기와 안내). 입력란의 메뉴는 「노력」을 붙인 이름을 쓴다 (AgentPick.tsx)
import { EFFORT_WORDS } from '@rw/core'
import type { ChatEffort } from './api'
import { say } from './i18n'

export const effortName = (e: ChatEffort) => say(EFFORT_WORDS[e])
