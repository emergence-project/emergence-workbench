/**
 * 계정 › 캘린더와 메모의 상태 (2027-01-01 승인 시안). 예제 앱은 진짜 구글이나 개인 저장소가 없어 답을 지어낸다.
 * 이름이 -problem으로 끝나면 둘 다 맞추지 못한 모양, 아니면 둘 다 맞춘 모양. 캘린더 줄이 보이게 내린다
 */
export const ACCOUNT_SYNC = new Set(['settings-account-sync', 'settings-account-sync-problem', 'phone-account-sync-problem'])

export async function fakeAccountSync(page, name, en) {
  await page.goto('about:blank')
  const bad = name.endsWith('-problem')
  const at = new Date(); at.setHours(bad ? 9 : 12, bad ? 5 : 20, 0, 0)
  const calendars = (en ? ['Research', 'Classes'] : ['연구', '수업']).map((label, i) => ({ id: `0000000${i}`, label, host: 'calendar.google.com', added: at.toISOString() }))
  const noGoogle = en ? 'Could not reach Google.' : '구글에 닿지 않습니다.'
  await page.route(/\/api\/google\/calendars$/, (route) => route.fulfill({ json: { calendars, sync: { connected: true, running: false, at: at.toISOString(), error: bad ? noGoogle : null } } }))
  const repo = { state: 'ok', branch: 'main', remote: null }
  await page.route(/\/api\/feedback\/personal$/, async (route) => {
    const res = await route.fetch(), was = await res.json()
    const error = bad ? (en ? 'Could not reach GitHub.' : 'GitHub에 닿지 않습니다.') : null
    return route.fulfill({ response: res, json: { ...was, repo: was.repo ?? repo, lastPull: { at: at.getTime(), error }, lastOk: at.getTime(), pushError: null } })
  })
}

export async function showAccountSync(page) {
  await page.locator('[data-ui="메모 동기화"]').filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await page.waitForTimeout(300)
}
