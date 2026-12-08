import { useCallback, useRef, type Dispatch, type SetStateAction } from 'react'
import { patchKnown, withLayout, type LayoutKind, type UiSettings, type WidgetPlace } from '@rw/core'
import { api } from './api'
import { t } from './i18n'
import { applyUi } from './ui'

/**
 * 첫 화면 위젯 배치 저장 (12/5, 라이브러리 첫 화면 · 앱 홈 12/6): 화면 종류마다 하나, undefined면 그 종류를 기본으로.
 * 고친 종류만 보내고 서버가 저장된 배치에 합친다 (12/7): 다른 창 · 다른 기기에서 고친 종류나, 켤 때 설정을 못 읽어 모르는 종류를 지우지 않는다.
 * 화면에는 바로 입히고(지금 값 prev에 합쳐, 처음 그린 때의 값이 아니라), 서버가 돌려준 모든 종류의 배치로 맞춘다. 늦게 온 옛 답은 버린다
 */
export function useScreenLayout(setUi: Dispatch<SetStateAction<UiSettings>>, flash: (message: string) => void) {
  const seq = useRef(0)
  return useCallback((kind: LayoutKind, next: WidgetPlace[] | undefined) => {
    // 배치와 함께 알던 위젯(12/8)도 서버와 같은 규칙으로 바로 고치고, 서버가 돌려준 값으로 맞춘다
    const put = (pick: (prev: UiSettings) => Pick<UiSettings, 'layouts' | 'layoutKnown'>) => setUi((prev) => {
      const { layouts, layoutKnown } = pick(prev)
      const ui: UiSettings = { ...prev, layouts, layoutKnown }
      if (!layoutKnown) delete ui.layoutKnown
      applyUi(ui)
      return ui
    })
    const patch = { [kind]: next ?? null }
    put((prev) => ({ layouts: withLayout(prev.layouts, kind, next), layoutKnown: patchKnown(prev.layoutKnown, patch) }))
    const mine = ++seq.current
    api.saveSettings({ layoutPatch: patch })
      .then((saved) => { if (mine === seq.current) put(() => ({ layouts: saved.layouts, layoutKnown: saved.layoutKnown })) })
      .catch((e: Error) => flash(t(`배치를 저장하지 못했습니다 — ${e.message}`, `Could not save the layout: ${e.message}`)))
  }, [setUi, flash])
}
