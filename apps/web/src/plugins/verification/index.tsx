/** 기계 검증 확장의 화면 쪽 (명세 123): 왼쪽 목차 「확장」의 줄과 그 줄이 여는 모아 보는 화면, 오른쪽 레일의 버튼과 칸 */
import { VERIFICATION_MANIFEST } from '@rw/core/plugins/verification'
import type { WebPlugin } from '..'
import { plural, t } from '../../i18n'
import { Icon } from '../../icons'
import { go } from '../../router'
import { BlockMark } from './BlockMark'
import { BlockPane } from './BlockPane'
import { showBlock, useTodoCount } from './pick'
import { VerificationPage } from './VerificationPage'

/** 할 일의 수는 이 줄에만 둔다: 판정 대기는 이미 작업의 차례로 세므로 프로젝트의 차례 수(useTurns)에 또 더하지 않는다 */
function Row({ rid, on }: { rid: string; on: boolean }) {
  const n = useTodoCount(rid, true)
  return (
    <button className={`nav side-row${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} data-ui="기계 검증 줄"
      title={t('노트의 정리와 정의를 모아 상태를 봅니다', 'Theorems and definitions in your notes, with their status')} onClick={() => go({ page: 'verification', rid })}>
      <span className="q-ico" aria-hidden>{Icon.verify}</span><span className="label">{t('기계 검증', 'Machine verification')}</span>
      {n > 0 && <span className="rail-count" title={t(`할 일 ${n}개`, plural(n, 'to-do'))}>{n}</span>}
    </button>
  )
}

export const verificationWeb: WebPlugin = {
  manifest: VERIFICATION_MANIFEST,
  projectQuery: 'verification',
  page: { name: 'verification', render: ({ rid }) => <VerificationPage key={rid} rid={rid} /> },
  rail: { icon: Icon.verify, useCount: useTodoCount, Pane: BlockPane },
  openBlock: showBlock,
  BlockMark,
  SidebarRow: ({ rid, route }) => <Row rid={rid} on={route.page === 'verification'} />,
}
