// 앱에 하나 있는 병합 창 (mergeOpen.ts가 연다)
import { useEffect, useState } from 'react'
import { flash } from './flash'
import { t } from './i18n'
import { MergeGallery } from './MergeGallery'
import { hostMerge, type Opening } from './mergeOpen'

const mergedFlash = (title: string) => flash(t(`「${title}」 병합을 저장했습니다`, `Saved the merge of "${title}"`))

export function MergeHost() {
  const [now, setNow] = useState<Opening | null>(null)
  useEffect(() => hostMerge(setNow), [])
  return now && <MergeGallery key={now.files[0]!.key} files={now.files} onClose={() => { setNow(null); now.onClose?.() }} onSaved={(f) => mergedFlash(f.title)} />
}
