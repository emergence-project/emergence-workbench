// 환경의 화면 이름 (명세 138): 설정의 환경 목록과 대화의 폴더 · 사이트 카드가 같은 이름을 쓴다
import type { ChatEnv } from '@rw/core'
import { t } from './i18n'

export const ENV_NAMES: Record<ChatEnv, string> = { central: t('중앙', 'Central'), project: t('프로젝트와 라이브러리', 'Projects and library'), app: t('앱 개발', 'App development') }
