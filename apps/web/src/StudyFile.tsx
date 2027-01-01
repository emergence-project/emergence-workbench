import { LIBRARY_RID, studyPlaceOf } from '@rw/core'
import { AgentPanel } from './AgentChats'
import { InfoOrAgent } from './AgentSide'
import { t } from './i18n'
import { OutputInfo } from './OutputInfo'
import { OutputTab } from './OutputTab'
import { useOutputs } from './outputsView'
import { TextButton } from './parts/Button'
import { TitleText } from './parts/cardParts'
import { cx } from './parts/cx'
import { usePhone } from './phoneLayout'
import { useScreenBar } from './phone/screen'
import { go } from './router'
import { useStudyBooks } from './studyData'

/** 공부 주제가 가진 작업물 하나 (2027-01-01 사용자 결정). 프로젝트의 작업물 탭과 같은 화면을 공부 안에서 연다: 위에 주제로 돌아가는 줄 */
export function StudyFilePage({ book, file, rightOpen, onSaved }: { book: string; file: string; rightOpen: boolean; onSaved(msg: string): void }) {
  const phone = usePhone(), rid = studyPlaceOf(book)
  const title = useStudyBooks().books?.find((b) => b.id === book)?.title ?? book
  const o = useOutputs(rid).data?.outputs.find((x) => x.id === file)
  useScreenBar(phone ? { title: o?.name ?? title, items: [] } : null)
  return (
    <main className="kn-page" data-ui="공부">
      <div className={cx('kh-layout st-layout', !rightOpen && 'no-right')}>
        <div className="st-file-page" data-ui="공부 파일">
          {/* 폰은 상단바의 「뒤로」가 이 일을 한다 */}
          {!phone && <div className="st-file-back"><TextButton sm data-ui="주제로 돌아가기" onClick={() => go({ page: 'study', book })}>‹ <TitleText text={title} /></TextButton></div>}
          <OutputTab rid={rid} id={file} focused />
        </div>
        {rightOpen && <InfoOrAgent ui="화면 정보" onSaved={onSaved}
          agent={<AgentPanel rid={LIBRARY_RID} note={{ kind: 'file', file: o ? `${o.folder}${o.name}` : `study/${book}.yaml`, title: o?.name ?? title }} onSaved={onSaved} />}>
          <OutputInfo key={file} rid={rid} id={file} place={t('이 공부 주제', 'This study topic')} />
        </InfoOrAgent>}
      </div>
    </main>
  )
}
