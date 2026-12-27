import type { ComponentProps, ReactNode } from 'react'
import { FileMark, fileChipClass } from '../fileIcons'
import { t } from '../i18n'
import { Icon } from '../icons'
import { LinkMark, linkChipClass, type LinkMarkKind } from '../linkMark'
import { cx } from './cx'

type LinkChipProps = Omit<ComponentProps<'button'>, 'name'> & {
  /** 갈 곳의 종류: 기호와 색을 정한다 (linkMark.tsx) */
  kind?: LinkMarkKind
  /** 저장소 파일이면 그 경로: 종류 기호의 흰 칩 */
  path?: string
  /** 아직 없는 글: 바탕 없이 옅은 테두리 */
  missing?: boolean
  /** 칩 뒤의 빼기 ×. removeName은 읽어 주는 이름 */
  onRemove?(): void
  removeName?: string
  children: ReactNode
}

/**
 * 링크 칩: 글이나 파일을 가리키는 것은 문장 안에서도 목록에서도 이 모양이다 (12/27 사용자 결정 「칩 규칙」, styles/parts/link-chip.css).
 * onClick이 없으면 누르지 않는 표시
 */
export function LinkChip({ kind = 'manuscript', path, missing, onRemove, removeName, className, children, ...p }: LinkChipProps) {
  const cls = cx('doc-chip', path ? fileChipClass(path) : linkChipClass(kind), missing && 'missing', className)
  const inner = <>{path ? <FileMark path={path} /> : <LinkMark kind={kind} />}<span className="doc-chip-t">{children}</span></>
  const chip = p.onClick ? <button type="button" {...p} className={cls}>{inner}</button>
    : <span className={cls} title={p.title}>{inner}</span>
  if (!onRemove) return chip
  const remove = t(`${removeName ?? ''} 제거`.trim(), `Remove ${removeName ?? ''}`.trim())
  return <span className="doc-chip-set">{chip}<button type="button" className="ac-chip-x" title={t('제거', 'Remove')} aria-label={remove} onClick={onRemove}>{Icon.x}</button></span>
}
