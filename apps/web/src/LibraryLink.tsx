import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { setupApi } from './api'
import { forgetFigures } from './figureEmbed'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { Button, TextButton } from './parts/Button'

const LIBRARY_AT = href({ page: 'settings', part: 'library' })

/** 공용 라이브러리 폴더를 정하는 곳(설정 › 라이브러리)으로 가는 링크. 라이브러리가 없다는 안내마다 같은 곳을 가리키게 한 곳에 둔다 */
export function LibraryLink() {
  return <TextButton href={LIBRARY_AT}>{t('설정 › 라이브러리', 'Settings › Library')}</TextButton>
}

/**
 * 라이브러리가 없다는 안내 뒤에 붙는 할 일 (12/12 STATUS 85 ①, 시안 「첫 라이브러리 단추 시안」, 사용자 「이대로 만들기」).
 * 「라이브러리 만들기」는 처음 켠 앱과 같은 자리(문서 › EmergenceWorkbench › library)에 만들고 바로 연결한다. 그 폴더가 있으면 그 폴더를 연결한다.
 * 만들 수 없으면(경로에 공백 등 · 예제 모드) 폴더를 정하는 곳으로 가는 링크만 둔다
 */
export function NoLibraryActions() {
  const client = useQueryClient()
  const where = useQuery({ queryKey: qk.setup, queryFn: setupApi.get }).data?.library.create
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!where) return <><LibraryLink />{t('에서 폴더를 정해 주세요.', ' is where you set it.')}</>
  const make = async () => {
    setBusy(true); setError('')
    try {
      client.setQueryData(qk.setup, await setupApi.createLibrary())
      // 지식 · 논문 · 그림 · 홈의 숫자가 모두 라이브러리를 읽으므로 다시 읽는다
      await client.invalidateQueries()
      // 그림 목록은 react-query 밖의 캐시라 따로 비운다 (작업물 목록의 띠가 남던 것)
      forgetFigures()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <span className="lib-create" data-ui="라이브러리 만들기">
      <Button primary sm disabled={busy} onClick={() => void make()}>{t('라이브러리 만들기', 'Create library')}</Button>
      <TextButton href={LIBRARY_AT}>{t('있는 폴더 고르기', 'Choose a folder')}</TextButton>
      <small className="muted">{t(`${where}에 만듭니다.`, `Creates it at ${where}.`)}</small>
      {error && <span className="error-text">{error}</span>}
    </span>
  )
}
