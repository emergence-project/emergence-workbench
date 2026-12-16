// 설정 › 앱 기본정보 「지금 버전」: 설치 파일로 깐 앱 (12/16 시안 「설정 버전 줄에 0.4.0 보이기」)
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BundledVersion } from './AppInfo'

const draw = (b: { commit: string; builtAt: string; version?: string }) => renderToStaticMarkup(<BundledVersion b={b} />)
const commit = '2e8a68b575c54a14bc2c34c6cbf85f8df9c15f01'
const builtAt = '2026-12-14T02:58:24.276Z'

describe('설치 파일로 깐 앱의 지금 버전', () => {
  it('릴리스 빌드는 번호를 굵게 앞에 두고, 날짜 · 커밋을 흐리게 보인다', () => {
    expect(draw({ commit, builtAt, version: '0.4.0' })).toBe('<b>0.4.0</b> · 설치 파일로 깐 앱 · <span class="muted">2026-12-14 · <code>2e8a68b</code></span>')
  })

  it('시험 빌드(build.json에 version 없음)는 전과 같다', () => {
    expect(draw({ commit, builtAt })).toBe('설치 파일로 깐 앱 · 2026-12-14 · <code>2e8a68b</code>')
  })
})
