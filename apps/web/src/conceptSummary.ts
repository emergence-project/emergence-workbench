// 개념노트의 요약 자리 (12/30 사용자, 명세 171): 제목과 첫 절 사이가 비어 있으면 그 줄에 흐린 안내를 보인다. 글을 적기 시작하면 사라진다
import type { Extension } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { summaryPlace } from '@rw/core'
import { t } from './i18n'

class SummaryHint extends WidgetType {
  eq() { return true }
  toDOM() {
    const el = document.createElement('span')
    el.className = 'cm-placeholder'
    el.textContent = t('한두 문장으로 요약', 'Summarize in a sentence or two')
    el.setAttribute('aria-hidden', 'true')
    return el
  }
  ignoreEvent() { return false }
}

const HINT = Decoration.widget({ widget: new SummaryHint(), side: 1 })

export function summaryHint(): Extension {
  return EditorView.decorations.compute(['doc'], (state) => {
    // 큰 노트 전체를 읽지 않는다. 빈 요약 자리는 맨 앞에만 있다
    const at = summaryPlace(state.doc.sliceString(0, 1000))
    return at < 0 ? Decoration.none : Decoration.set(HINT.range(at))
  })
}
