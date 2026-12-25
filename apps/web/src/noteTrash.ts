// 노트를 휴지통에 넣기와 되돌리기 (Topics.tsx에서 나눔: Manuscript.tsx · docTools.tsx도 써서 서로 불러오지 않게)
import type { ManuscriptInfo, ResearchApi } from './api'
import type { FlashAction } from './App'
import { eulReul, t as tr } from './i18n'

export { TRASH_DAYS } from '@rw/core/contract/research'

/** 연구노트·계산 노트를 바로 지우고 되돌리기를 알린다. 휴지통에 15일 보관하며 원고는 지우지 않는다. screen: 지운 뒤 · 되돌린 뒤 화면이 할 일 (탭 닫기 · 다시 열기) */
export function trashNoteWithUndo(rapi: ResearchApi, ms: ManuscriptInfo, onChanged: () => void, onSaved: (m: string, action?: FlashAction) => void, screen: { gone?(): void; back?(): void } = {}) {
  return rapi.trashNote(ms.key).then((trashed) => {
    screen.gone?.()
    onChanged()
    onSaved(tr(`"${ms.name}"${eulReul(ms.name)} 지웠습니다`, `Deleted "${ms.name}"`), {
      label: tr('되돌리기', 'Undo'),
      run: () => rapi.restoreNote(trashed.id)
        .then(() => { onChanged(); screen.back?.(); onSaved(tr('되살렸습니다', 'Restored')) })
        .catch((e: Error) => onSaved(e.message)),
    })
  }).catch((e: Error) => onSaved(e.message))
}
