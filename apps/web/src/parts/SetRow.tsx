import type { ReactNode, Ref } from 'react'

/**
 * 설정 절의 기준 모양 (11/29 사용자 결정 「설정의 절 모양과 켬 · 끔 부품을 하나로」 안 A): 줄 카드(.set-rows) 안의 한 줄 =
 * 왼쪽 이름 + 한 줄 설명, 오른쪽 값. 긴 설명은 소개 › 설정에 두고 여기에는 한 줄만 (.agents/design/design-system.md 6절).
 * `ui` is the feedback part name (data-ui, kept Korean); `name` is what the screen shows.
 */
export function SetRow({ ui, item, name, desc, note, children, className, ref }: { ui?: string; item?: string; name: ReactNode; desc?: ReactNode; note?: ReactNode; children?: ReactNode; className?: string; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={`set-row${className ? ` ${className}` : ''}`} data-ui={ui} data-ui-item={item}>
      <div>
        <div className="set-name">{name}</div>
        {desc && <div className="set-desc">{desc}</div>}
        {note}
      </div>
      {children}
    </div>
  )
}

/**
 * 켬 · 끔 스위치 (styles/parts/switch.css): 누르면 바로 적용되는 켬 · 끔은 모두 이것 (11/29 결정 안 A).
 * 「저장」을 눌러야 적용되는 창 안의 켬 · 끔은 체크 상자 그대로. `text`를 주면 스위치 오른쪽에 이름을 붙이고, 이름을 눌러도 바뀐다.
 */
export function Switch({ on, onChange, label, text, disabled, ui }: { on: boolean; onChange(on: boolean): void; label?: string; text?: ReactNode; disabled?: boolean; ui?: string }) {
  // `label`은 `text`가 있어도 그 스위치의 이름이 된다 (같은 글자 「자동」이 여럿인 줄에서 어느 줄의 것인지 알리게)
  const button = <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} data-ui={ui} onClick={() => onChange(!on)} />
  return text ? <label className={`switch-field${disabled ? ' off' : ''}`}>{button}{text}</label> : button
}
