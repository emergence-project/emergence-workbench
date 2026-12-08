import { useQuery } from '@tanstack/react-query'
import { namesView } from './api'
import { lang, t } from './i18n'
import { qk } from './queries'

/**
 * 소개 › 참조 › 이름 사전 (STATUS 할 일 16, reference/names.md의 figure): 정본은 저장소의 docs/names.yaml 하나이고, 서버가 읽어 준다.
 * 뜻과 쓰지 않을 말은 화면 언어의 칸을 보인다.
 */
export function NamesTable() {
  const q = useQuery({ queryKey: qk.names, queryFn: namesView, staleTime: 60_000 })
  if (q.error) return <p className="error-text">{String(q.error)}</p>
  if (!q.data) return <p className="muted">{t('불러오는 중', 'Loading')}</p>
  if (q.data.error) return <p className="error-text">{t(`이름 사전을 읽지 못했습니다: ${q.data.error}`, `Could not read the name dictionary: ${q.data.error}`)}</p>
  const names = q.data.names
  if (!names.length) return <p className="muted">{t('이 앱에는 이름 사전이 없습니다. 앱 저장소(docs/names.yaml)에서 앱을 돌릴 때 보입니다.', 'This copy of the app has no name dictionary. It shows when the app runs from its repository (docs/names.yaml).')}</p>
  return (
    <table className="about-sym-table about-names-table" data-ui="이름 사전 표">
      <thead><tr><th>{t('이름', 'Name')}</th><th>English</th><th>{t('뜻', 'Meaning')}</th><th>{t('쓰지 않을 말', 'Words to avoid')}</th><th>{t('코드 이름', 'Code name')}</th></tr></thead>
      <tbody>
        {names.map((n) => (
          <tr key={n.name}>
            <td><b>{n.name}</b></td><td>{n.en}</td><td>{n.meaning[lang]}</td>
            <td className="muted">{n.avoid[lang].join(' · ')}</td>
            <td>{n.code && <code>{n.code}</code>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
