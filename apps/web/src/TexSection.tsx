import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { texApi } from './api'
import { onWindows, shown as storedName, t } from './i18n'
import { Button } from './parts/Button'
import { FindBox } from './parts/FindBox'
import { Switch } from './parts/SetRow'
import { qk } from './queries'
import { TexJobLine, texSummary, useTex, useTexPackages } from './texStatus'
import { SecHead } from './parts/PageHead'

/**
 * 설정 › LaTeX 맨 위 「TeX」 절 (명세 84, 12/12 고친 시안 「추천대로 승인」): TeX 종류와 설치된 패키지를 보인다.
 * 누락은 여기서 한꺼번에 설치하지 않고, 서식을 만들거나 쓸 때 그 자리에서 묻는다(texStatus.tsx TexAsk · TexMissingAsk).
 * TeX가 없을 때만 여기서 TinyTeX를 받는다. 앱은 관리자 권한을 쓰지 않는다.
 */
export function TexSection({ onSaved }: { onSaved(message: string): void }) {
  const qc = useQueryClient()
  const tex = useTex()
  const s = tex.data
  const list = useTexPackages(!!s?.found)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [usedOnly, setUsedOnly] = useState(false)
  const job = s?.job ?? null
  const running = job?.state === 'running'
  const tinyJob = job?.target === 'tinytex' ? job : null

  const installTinyTex = async () => {
    setBusy(true)
    try { qc.setQueryData(qk.tex, await texApi.install({})) } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const check = () => { void qc.invalidateQueries({ queryKey: qk.tex }); void qc.invalidateQueries({ queryKey: qk.setup }) }

  const all = list.data?.available ? list.data.packages : []
  const needle = q.trim().toLowerCase()
  const shown = all.filter((p) => (!usedOnly || p.uses.length > 0) && (!needle || p.name.toLowerCase().includes(needle) || p.uses.some((u) => u.toLowerCase().includes(needle))))
  const usedCount = all.filter((p) => p.uses.length > 0).length

  const action = !s ? null
    : running && tinyJob ? <Button disabled>{t('설치하는 중…', 'Installing…')}</Button>
    : s.install === 'tinytex' ? <Button primary disabled={busy || running} onClick={() => void installTinyTex()}>{t('TinyTeX 설치', 'Install TinyTeX')}</Button>
    : <Button disabled={tex.isFetching || list.isFetching} onClick={check}>{t('다시 확인', 'Check again')}</Button>

  return (
    <section id="latex-tex" data-ui="TeX">
      <SecHead>
        <h2>TeX</h2><span className="count">{s ? texSummary(s, list.data?.available ? all.length : null) : tex.error ? tex.error.message : '…'}</span><span className="sp" />
        {action}
      </SecHead>
      {tinyJob && <TexJobLine job={tinyJob} />}
      {s && !running && s.install === 'tinytex' && (
        <p className="tex-note">{t('원고 · 노트를 PDF로 만들 때 필요합니다. 앱이 TinyTeX를 받아 내 폴더(~/Library/TinyTeX)에 둡니다. 관리자 권한은 필요 없습니다. 서식에 필요한 패키지는 그 서식을 쓸 때 묻습니다.', 'Needed to make PDFs of manuscripts and notes. The app downloads TinyTeX into your folder (~/Library/TinyTeX). No admin rights needed. It asks about the packages a template needs when you use that template.')}</p>
      )}
      {s?.found && list.data && !list.data.available && (
        <p className="muted tex-note">{onWindows
          ? t('이 TeX의 패키지 목록은 MiKTeX나 TeX Live의 꾸러미 관리자에서 보세요.', 'See this TeX\'s package list in the MiKTeX or TeX Live package manager.')
          : t('이 TeX에는 tlmgr가 없어 설치된 패키지 목록을 읽지 못합니다.', 'This TeX has no tlmgr, so the app cannot read its package list.')}</p>
      )}
      {s?.found && list.data?.available && (
        <div className="tex-packages" data-ui="TeX 설치된 패키지">
          <div className="tex-packages-head">
            <FindBox value={q} slash={false} onChange={(e) => setQ(e.target.value)} placeholder={t('패키지 찾기', 'Find a package')} aria-label={t('패키지 찾기', 'Find a package')} />
            <Switch on={usedOnly} onChange={setUsedOnly} ui="TeX 서식에 쓰는 것만" text={t(`서식에 쓰는 것만 (${usedCount})`, `Used by templates only (${usedCount})`)} />
          </div>
          <ul className="tex-package-list">
            {shown.slice(0, 200).map((p) => (
              <li key={p.name} data-ui="TeX 설치된 패키지 줄" data-ui-item={p.name}>
                <code>{p.name}</code>
                {p.uses.length > 0 && <span className="tex-package-uses">{p.uses.map(storedName).join(' · ')}</span>}
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="muted tex-note">{t('맞는 패키지가 없습니다.', 'No matching packages.')}</p>}
          {shown.length > 200 && <p className="muted tex-note">{t(`${shown.length}개 가운데 200개를 보입니다. 찾기로 좁히세요.`, `Showing 200 of ${shown.length}. Narrow it with Find.`)}</p>}
          <p className="muted tex-note">{t('누락된 패키지는 서식을 만들거나 고를 때, 컴파일이 패키지를 못 찾을 때 그 자리에서 묻습니다.', 'The app asks about missing packages where you need them: when you make or pick a template, or when a compile cannot find one.')}</p>
        </div>
      )}
    </section>
  )
}
