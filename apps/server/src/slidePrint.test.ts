// 고칠 수 없는 슬라이드의 표시와, 슬라이드를 PDF로 내보내는 쪽 (명세 169)
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { createMcpServer } from './mcp.js'
import { printPage, SLIDE_PRINT_CSP } from './slidePrint.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const PAGE = '<!doctype html><html><head><title>쪽</title></head><body><p>글</p></body></html>'
const DECK = PAGE.replace('</head>', '<meta name="hz:slide-selector" content=".slide"></head>').replace('<p>글</p>', '<section class="slide"><p data-text-path="0">글</p></section>')
type Row = { id: string; page?: string; beamer?: true; slides?: true }
const add = async (name: string, text: string, kind?: string): Promise<Row> => {
  fs.writeFileSync(path.join(repo, name), text)
  return (await app.inject({ method: 'POST', url: `${R}/outputs`, headers: { 'x-rw-agent': 'claude-code' }, payload: { path: name, ...(kind && { kind }) } })).json<{ output: Row }>().output
}

describe('앱이 고칠 글을 찾아 주는 쪽', () => {
  it('이름이 슬라이드인 웹 쪽 · 시안 · beamer를 가른다. 보고서와 다른 tex 문서는 아니다', async () => {
    expect((await add('설정 시안.html', PAGE, 'mockup')).page).toBe('mockup')
    expect((await add('talk slides.html', PAGE, 'mockup')).page).toBe('slides')
    expect((await add('발표.html', PAGE)).page).toBe('slides')
    expect(await add('b.html', DECK, 'mockup')).not.toHaveProperty('page')
    expect((await add('landslide.html', PAGE)).page).toBe('mockup')
    expect((await add('발표 자료.html', PAGE, 'report')).page).toBeUndefined()
    expect((await add('talk.tex', '% 발표\n\\documentclass[aspectratio=169]{beamer}\n\\begin{document}\\end{document}')).beamer).toBe(true)
    expect((await add('note.tex', '% \\documentclass{beamer}\n\\documentclass{article}')).beamer).toBeUndefined()
  })
  it('output_add의 답은 tex 슬라이드에만 HTML도 건네라고 적는다', async () => {
    const seen: typeof fetch = async (url, init) => {
      const r = await app.inject({ method: 'POST', url: new URL(String(url)).pathname, headers: { 'x-rw-agent': 'claude-code', 'content-type': 'application/json' }, payload: String(init?.body) })
      return new Response(r.body, { status: r.statusCode, headers: { 'content-type': 'application/json' } })
    }
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: seen }).connect(a)
    const c = new Client({ name: 'claude-code', version: '0' })
    await c.connect(b)
    const say = async (name: string, text: string) => {
      fs.writeFileSync(path.join(repo, name), text)
      return JSON.stringify((await c.callTool({ name: 'output_add', arguments: { project: decodeURIComponent(R.split('/').at(-1)!), path: name } })).content)
    }
    expect(await say('talk.tex', '\\documentclass{beamer}')).toContain('hand them over too')
    const page = await say('plain slides.html', PAGE)
    expect(page).toContain('Handed over'); expect(page).not.toContain('hand them over too')
  })
})

describe('PDF로 내보내기', () => {
  it('작업물 탭과 같은 벽에 인쇄 창만 더 연다', async () => {
    const o = await add('deck.html', DECK)
    const r = await app.inject({ method: 'GET', url: `${R}/outputs/${o.id}/file?view=print` })
    expect(r.headers['content-security-policy']).toBe(SLIDE_PRINT_CSP)
    expect(SLIDE_PRINT_CSP).toMatch(/connect-src 'none'.*sandbox allow-scripts allow-modals$/)
    expect(r.body).toContain('<iframe sandbox="allow-scripts allow-modals"')
    expect(r.body).not.toContain('allow-same-origin')
    const t = await add('t.csv', 'a,b\n1,2\n')
    expect((await app.inject({ method: 'GET', url: `${R}/outputs/${t.id}/file?view=print` })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `${R}/outputs/${t.id}/open`, payload: { print: true } })).statusCode).toBe(400)
  })
  it('브라우저로 바로 여는 파일에도 바깥 연결을 막는 meta가 있고, 스크립트는 끝까지 읽힌다', () => {
    const page = printPage(DECK)
    expect(page).toMatch(/<meta http-equiv="content-security-policy" content="default-src 'none'.*connect-src 'none'/)
    expect(page).not.toMatch(/content="[^"]*(?:sandbox|frame-ancestors)/)
    const inner = page.replaceAll('&quot;', '"').replaceAll('&amp;', '&')
    for (const m of inner.matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(() => new Function(m[1]!)).not.toThrow()
  })
})
