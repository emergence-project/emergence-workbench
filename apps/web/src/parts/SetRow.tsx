import type { ReactNode, Ref } from 'react'
import { cx } from './cx'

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
 * 낮은 줄 (12/25 승인 시안 「폴더와 사이트 목록」): 길어질 수 있는 목록의 한 줄. 34px 안에 기호 · 이름 · 설명 · 값 · 단추를 두고, 칸의 자리는 줄마다 같다.
 * 설명과 값이 없으면(사이트) 이름과 단추만 있다. 좁으면 설명이, 고르기(.set-low-pick)도 이름 아래로 간다. 이름과 설명은 한 줄에서 자르고, 모두는 툴팁에.
 * 목록의 틀은 `.set-rows.low`: 찾기 줄(.set-find)은 그대로 있고 `.set-scroll`만 스크롤한다 (styles/settings.css)
 */
export function LowSetRow({ ui, item, icon, name, desc, bad, value, children }: { ui?: string; item?: string; icon?: ReactNode; name: string; desc?: string; /** 문제가 있는 줄: 설명을 붉게 */ bad?: boolean; value?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cx('set-low', desc == null && 'bare')} data-ui={ui} data-ui-item={item}>
      {icon}
      <span className="set-low-name" title={name}>{name}</span>
      {desc != null && <span className={cx('set-low-desc', bad && 'error-text')} title={desc}>{desc}</span>}
      {value != null && <span className="set-low-value">{value}</span>}
      <span className="set-low-act">{children}</span>
    </div>
  )
}

/**
 * 켬 · 끔 스위치 (styles/parts/switch.css): 누르면 바로 적용되는 켬 · 끔은 모두 이것 (11/29 결정 안 A).
 * 「저장」을 눌러야 적용되는 창 안의 켬 · 끔은 체크 상자 그대로. `text`를 주면 스위치 오른쪽에 이름을 붙이고, 이름을 눌러도 바뀐다.
 */
export function Switch({ on, onChange, label, text, disabled, ui, tip }: { on: boolean; onChange(on: boolean): void; label?: string; text?: ReactNode; disabled?: boolean; ui?: string; /** 스위치의 뜻을 푸는 툴팁 (여러 줄) */ tip?: string }) {
  // `label`은 `text`가 있어도 그 스위치의 이름이 된다 (같은 글자 「자동」이 여럿인 줄에서 어느 줄의 것인지 알리게)
  const button = <button type="button" role="switch" className={tip ? 'switch tip-wrap tip-start' : 'switch'} data-tip={tip} aria-checked={on} aria-label={label} disabled={disabled} data-ui={ui} onClick={() => onChange(!on)} />
  return text ? <label className={`switch-field${disabled ? ' off' : ''}`}>{button}{text}</label> : button
}
