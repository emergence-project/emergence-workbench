// TeX 상태를 여러 화면이 함께 읽는 것 (설정 › LaTeX 「TeX」 절 TexSection.tsx · 계정 › TeX 줄 · 컴파일 오류 줄, 명세 84)
import { useQuery } from '@tanstack/react-query'
import { texApi, type TexStatus } from './api'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { qk } from './queries'
import { href } from './router'

export const DIST: Record<NonNullable<TexStatus['dist']>, string> = { tinytex: 'TinyTeX', mactex: 'MacTeX', texlive: 'TeX Live', miktex: 'MiKTeX' }

/** 설치하는 동안 1초마다 다시 읽는다 (설치는 서버가 이어서 하므로 다른 화면으로 가도 된다) */
export function useTex() {
  return useQuery({ queryKey: qk.tex, queryFn: texApi.get, refetchInterval: (q) => (q.state.data?.job?.state === 'running' ? 1000 : false) })
}

/** 한 줄 요약: 「TinyTeX 2025 · 누락 12개」 (계정 › TeX 줄도 쓴다) */
export function texSummary(s: TexStatus): string {
  if (!s.found) return t('TeX 없음', 'No TeX')
  const name = [s.dist ? DIST[s.dist] : 'TeX', s.year].filter(Boolean).join(' ')
  if (s.job?.state === 'running') return t(`${name} · 설치하는 중`, `${name} · installing`)
  return s.packages.length ? t(`${name} · 누락 ${s.packages.length}개`, `${name} · ${s.packages.length} missing`) : t(`${name} · 다 있음`, `${name} · all present`)
}

/** 설정 › LaTeX로 가는 링크 (계정 › TeX 줄, 컴파일 오류 줄) */
export function TexInstallLink() {
  return <TextButton className="solo nowrap" href={href({ page: 'settings', part: 'latex' })}>{t('설정 › LaTeX에서 설치 ›', 'Install in Settings › LaTeX ›')}</TextButton>
}

/** LaTeX 오류 글이 빠진 클래스 · 패키지 파일이면 설치하는 곳 링크 */
export function TexMissingLink({ message }: { message: string }) {
  return /\.(sty|cls)' not found/.test(message) ? <> <TexInstallLink /></> : null
}
