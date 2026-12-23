// 작업물 웹 쪽의 가둠 (12/22): 파일 주소는 스크립트를 막고, 작업물 탭의 틀(?view=frame)은 스크립트만 풀고 바깥 · 앱을 막는다
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { outputFrame, OUTPUT_FRAME_CSP } from './outputFrame.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const add = async (name: string, text: string) => {
  fs.writeFileSync(path.join(repo, name), text)
  const r = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: { 'x-rw-agent': 'claude-code' }, payload: { path: name, description: '예제' } })
  return (r.json() as { output: { id: string } }).output.id
}
const PAGE = '<!doctype html><title>판</title><p class="a">값 & "따옴표"</p><script>document.title = "x"</script>'

describe('작업물 웹 쪽', () => {
  it('파일 주소는 스크립트를 돌리지 않는다 (공통 훅이 풀지 않는다)', async () => {
    const id = await add('board.html', PAGE)
    const r = await app.inject({ method: 'GET', url: `${R}/outputs/${id}/file` })
    expect(r.headers['content-security-policy']).toBe("script-src 'none'; sandbox")
    expect(r.headers['x-content-type-options']).toBe('nosniff')
    expect(r.body).toBe(PAGE)
  })
  it('틀 주소는 스크립트만 풀고, 출처 · 바깥 연결 · 양식 · 안쪽 틀의 이동을 막는다', async () => {
    const id = await add('board.html', PAGE)
    const r = await app.inject({ method: 'GET', url: `${R}/outputs/${id}/file?view=frame` })
    const csp = String(r.headers['content-security-policy'])
    expect(csp).toBe(OUTPUT_FRAME_CSP)
    const rules = Object.fromEntries(csp.split('; ').map((x) => [x.split(' ')[0]!, x.split(' ').slice(1).join(' ')]))
    expect(rules).toMatchObject({ 'default-src': "'none'", 'connect-src': "'none'", 'frame-src': "'none'", 'form-action': "'none'", 'frame-ancestors': "'self'", sandbox: 'allow-scripts' })
    // 주소를 받는 규칙이 없다: 'self'도, http(s)도, *도
    expect(csp.replace("frame-ancestors 'self'", '')).not.toMatch(/'self'|https?:|\*/)
    expect(r.headers['referrer-policy']).toBe('no-referrer')
    expect(r.body).toContain('<iframe sandbox="allow-scripts" srcdoc="')
    expect(r.body).not.toContain('allow-same-origin')
  })
  it('원래 쪽은 srcdoc 안에만 있고(따옴표로 빠져나오지 못한다), WebRTC를 없애는 줄이 먼저 돈다', () => {
    const out = outputFrame('<!-- a --><!DOCTYPE html><p title="x">&amp;</p>"></iframe><script>1</script>')
    expect(out).toContain('srcdoc="<!-- a --><!DOCTYPE html><base href=&quot;about:srcdoc&quot;><script>delete window.RTCPeerConnection;delete window.webkitRTCPeerConnection;document.currentScript.remove()</script><p title=&quot;x&quot;>&amp;amp;</p>&quot;></iframe>')
    expect(out.match(/"/g)).toHaveLength(6)
    expect(outputFrame('<p>1</p>')).toContain('srcdoc="<base href=&quot;about:srcdoc&quot;><script>delete window.RTC')
  })
  it('웹 쪽이 아니면 틀로 주지 않는다', async () => {
    const id = await add('note.md', '# 글')
    for (const v of ['frame', 'raw']) expect((await app.inject({ method: 'GET', url: `${R}/outputs/${id}/file?view=${v}` })).statusCode).toBe(400)
  })
})
