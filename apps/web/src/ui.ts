import { DEFAULT_UI, normalizeUi, type UiSettings } from '@rw/core'
import { useSyncExternalStore } from 'react'
import type { PaintColor } from './api/papers'
import { store } from './store'

/**
 * 화면 설정을 문서 맨 위(<html>)에 입힌다. 색·크기는 tokens.css가 이 표시를 보고 정한다.
 *   data-theme      light | dark (없으면 시스템을 따름)
 *   data-accent     강조 색 (기본 흑백이면 없음)
 *   --ui-scale      글자 크기 배율
 *   --density       여백 배율
 *   --editor-*      LaTeX 편집기 글꼴·크기·줄 간격
 *   data-part-*     부품 모양 (모서리 · 높이 · 켜짐 표시 · 글자 버튼 굵기 · 밑줄). 기본값이면 표시가 없다 (styles/parts/look.css)
 * 설정의 정본은 서버의 config.yaml이다. 여기서는 첫 화면이 번쩍이지 않게 이 브라우저에 사본만 둔다.
 */
const CACHE = 'rw-ui'
const UI_CHANGED = 'rw-ui-changed'
const OLD_THEME = 'rw-theme'
let appliedUi: UiSettings | undefined

export const FONT_SCALE: Record<UiSettings['fontSize'], number> = { small: 0.92, normal: 1, large: 1.1 }
export const DENSITY: Record<UiSettings['density'], number> = { compact: 0.72, normal: 1, comfortable: 1.25 }
export const EDITOR_FONT: Record<UiSettings['editorFont'], string> = {
  menlo: 'Menlo, monospace',
  monaco: 'Monaco, Menlo, monospace',
  'noto-mono': '"Noto Sans Mono", Menlo, monospace',
  courier: '"Courier New", Courier, monospace',
}

const PART_ATTRS = [['partRadius', 'data-part-radius'], ['partHeight', 'data-part-height'], ['partOn', 'data-part-on'], ['linkWeight', 'data-link-weight'], ['linkUnderline', 'data-link-underline']] as const

export function applyUi(ui: UiSettings): void {
  appliedUi = ui
  const root = document.documentElement
  if (ui.theme === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', ui.theme)
  // 폰의 상태 표시줄 색 (index.html의 theme-color 둘): 앱에서 고른 테마를 따른다. 전에는 시스템 테마만 따랐다
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = m.dataset.scheme
    m.media = ui.theme === 'system' ? `(prefers-color-scheme: ${own})` : own === ui.theme ? 'all' : 'not all'
  }
  if (ui.accent === 'mono') root.removeAttribute('data-accent')
  else root.setAttribute('data-accent', ui.accent)
  root.style.setProperty('--ui-scale', String(FONT_SCALE[ui.fontSize]))
  root.style.setProperty('--density', String(DENSITY[ui.density]))
  root.style.setProperty('--editor-font', EDITOR_FONT[ui.editorFont])
  root.style.setProperty('--editor-size', `${ui.editorSize}px`)
  root.style.setProperty('--editor-lh', String(ui.editorLineHeight))
  for (const [key, attr] of PART_ATTRS) {
    if (ui[key] === DEFAULT_UI[key]) root.removeAttribute(attr)
    else root.setAttribute(attr, String(ui[key]))
  }
  store.set(CACHE, ui)
  window.dispatchEvent(new Event(UI_CHANGED))
}

/** 설정 화면 밖에서(설정 제안 카드) 화면 설정을 저장했다: 앱이 다시 읽어 입힌다 (App.tsx). 언어가 바뀌었으면 화면을 다시 연다 (i18n.ts) */
export const UI_SAVED = 'rw-ui-saved'

function subscribeUi(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === CACHE || event.key === null) { appliedUi = undefined; onChange() }
  }
  window.addEventListener(UI_CHANGED, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(UI_CHANGED, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** 지금 입힌 화면 설정 (누르는 때에 한 번 읽는 곳에서) */
export const currentUi = (): UiSettings => appliedUi ?? cachedUi()

/** 열린 노트·PDF도 설정에서 바꾼 처음 색을 곧바로 따른다. */
export function useHighlightColor(): PaintColor {
  return useSyncExternalStore(subscribeUi, () => (appliedUi ?? cachedUi()).highlightColor, () => DEFAULT_UI.highlightColor)
}

/** 빈 글은 없는 것으로 (전에도 빈 값이면 다음 기록을 읽었다) */
const filled = (v: unknown) => v !== ''
export function cachedUi(): UiSettings {
  const ui = store.get<UiSettings | null>(CACHE, null, (v) => (filled(v) ? normalizeUi(v) : undefined))
  // 예전 테마 기록(rw-theme)을 이어받는다
  return ui ?? store.get(OLD_THEME, DEFAULT_UI, (v) => (filled(v) ? normalizeUi({ theme: v ?? 'system' }) : undefined))
}
