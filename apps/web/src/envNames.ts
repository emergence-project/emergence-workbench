// 환경의 화면 이름 (명세 138): 설정의 환경 목록과 대화의 폴더 · 사이트 카드가 같은 이름을 쓴다
import { ENV_WORDS, type ChatEnv } from '@rw/core'
import { say } from './i18n'

export const ENV_NAMES: Record<ChatEnv, string> = { central: say(ENV_WORDS.central), project: say(ENV_WORDS.project), app: say(ENV_WORDS.app) }
