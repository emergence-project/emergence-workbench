/**
 * 두 패널 보기의 부품: 경계선 끌기와, 오른쪽에 여는 패널 하나. 모양은 프로젝트의 작업 화면(Workspace.tsx)과 같은 규칙(.ws*)을 쓴다.
 * 프로젝트 밖의 화면(앱 문서)도 같은 분할 보기를 쓰게 뽑았다 (12/29 사용자: 새로 만들지 말고 앱의 기본 분할 보기로).
 */
import { useState, type PointerEvent as Press, type ReactNode, type RefObject } from 'react'
import { Icon } from './icons'
import { t } from './i18n'
import { IconButton } from './parts/Button'
import { store } from './store'

/** 경계선을 끌어 왼쪽 패널의 비율을 바꾼다. rest는 두 패널이 쓰지 않는 폭(오른쪽 사이드바) */
export function dragSplit(e: Press, box: RefObject<HTMLElement | null>, set: (frac: number) => void, done?: (frac: number) => void, rest = 0) {
  e.preventDefault()
  const rect = box.current?.getBoundingClientRect()
  if (!rect) return
  let frac: number | undefined
  const onMove = (ev: PointerEvent) => { frac = Math.min(0.8, Math.max(0.2, (ev.clientX - rect.left) / (rect.width - rest))); set(frac) }
  const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); document.body.classList.remove('resizing'); if (frac !== undefined) done?.(frac) }
  document.body.classList.add('resizing')
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

export const splitColumns = (frac: number) => `minmax(0, ${frac}fr) 5px minmax(0, ${1 - frac}fr)`

export const SplitDivider = ({ onPointerDown }: { onPointerDown(e: Press): void }) =>
  <div className="ws-divider" onPointerDown={onPointerDown} role="separator" aria-label={t('두 패널 경계 — 끌어서 크기 조절', 'Border between panes: drag to resize')} />

const isFrac = (v: unknown) => (typeof v === 'number' && v >= 0.2 && v <= 0.8 ? v : undefined)
/** 프로젝트 밖 화면의 비율. 이 컴퓨터에 기억한다 */
export function useSplit(key: string, box: RefObject<HTMLElement | null>) {
  const [frac, setFrac] = useState(() => store.get(key, 0.5, isFrac))
  return { columns: splitColumns(frac), drag: (e: Press) => dragSplit(e, box, setFrac, (f) => store.set(key, f)) }
}

/** 오른쪽 패널: 탭 하나와 그 글. ×나 두 패널 단추로 닫는다 */
export function SidePane({ ui, name, uiName, icon, onDrag, onClose, children }: { ui: string; name: string; uiName: string; icon: ReactNode; onDrag(e: Press): void; onClose(): void; children: ReactNode }) {
  return <>
    <SplitDivider onPointerDown={onDrag} />
    <section className="ws-pane" data-ui={ui} aria-label={name}>
      <div className="ws-tabs-wrap">
        <div className="ws-tabs" role="tablist" data-ui="탭">
          <div role="tab" aria-selected className="ws-tab on" data-ui="탭 하나" data-ui-item={uiName} title={name}>
            <i aria-hidden>{icon}</i><span>{name}</span>
            <button className="x" aria-label={t(`탭 닫기: ${name}`, `Close tab: ${name}`)} onClick={onClose}>×</button>
          </div>
        </div>
        <IconButton sm on className="ws-split" data-ui="두 칸 켜고 끄기" data-tip={t('두 패널', 'Two panes')} aria-label={t('두 패널로 보기 켜고 끄기', 'Toggle two-pane view')} aria-pressed onClick={onClose}>{Icon.split}</IconButton>
      </div>
      <div className="ws-body"><div className="ws-slot"><div className="ws-doc"><section className="pane"><div className="scroll">{children}</div></section></div></div></div>
    </section>
  </>
}
