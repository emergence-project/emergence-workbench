import type { ComponentProps } from 'react'
import { APP_OPENABLE } from '@rw/core'
import { openAppLabel, t } from '../i18n'
import { usePhone } from '../phoneLayout'
import { Popover } from './Popover'

/**
 * 파일 하나의 ⋯ 메뉴 (명세 133): 전체 경로 복사 · 저장소 안 경로 복사 · 이름 복사 · 맥 앱으로 열기(앱이 여는 종류의 파일만).
 * 파일 나무(FileTree.tsx)와 앱 문서의 「정보」가 함께 쓴다.
 * 이 컴퓨터에 파일이 없거나(fullPath가 없음) 폰이면 저장소 안 경로와 이름만 보인다: 폰에 이 컴퓨터의 경로를 주어도 쓸 데가 없다.
 */
export function PathMenu({ path, fullPath, onOpenApp, onSaid, onClose, ...at }: Pick<ComponentProps<typeof Popover>, 'anchor' | 'align' | 'onClose'> & {
  /** 저장소 기준 경로 */
  path: string
  /** 이 컴퓨터의 전체 경로 */
  fullPath?: string | null
  onOpenApp?(): Promise<unknown>
  /** 복사한 결과 · 열지 못한 이유를 그 자리에 알린다 */
  onSaid(text: string): void
}) {
  const here = !usePhone() && !!fullPath
  const copy = (text: string) => {
    onClose()
    navigator.clipboard.writeText(text).then(() => onSaid(t('복사했습니다', 'Copied')), () => onSaid(t('복사하지 못했습니다', 'Could not copy')))
  }
  return (
    <Popover {...at} onClose={onClose} className="fv-menu" role="menu" data-ui="파일 줄 메뉴 항목">
      {here && <button role="menuitem" onClick={() => copy(fullPath)}>{t('전체 경로 복사', 'Copy full path')}</button>}
      <button role="menuitem" onClick={() => copy(path)}>{t('저장소 안 경로 복사', 'Copy path in repository')}</button>
      <button role="menuitem" onClick={() => copy(path.split('/').pop() ?? path)}>{t('이름 복사', 'Copy name')}</button>
      {here && onOpenApp && APP_OPENABLE.test(path) && <button role="menuitem" onClick={() => { onClose(); onOpenApp().catch((e: unknown) => onSaid(e instanceof Error ? e.message : String(e))) }}>{openAppLabel()}</button>}
    </Popover>
  )
}
