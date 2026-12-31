import { existsSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AgentLogo } from './agentLogos'

it('Antigravity는 공식 컬러 그림이고, 그 파일이 앱에 들어 있다 (12/31)', () => {
  const src = /<image href="([^"]+)"/.exec(renderToStaticMarkup(<AgentLogo agent="x-Antigravity" />))?.[1]
  expect(src).toBe('/agent-logos/antigravity.png')
  expect(existsSync(new URL(`../public${src}`, import.meta.url))).toBe(true)
})

it('다른 에이전트의 로고는 그대로 선 그림이다', () => {
  for (const agent of ['claude-code', 'codex', 'gemini', 'x-Grok'] as const) expect(renderToStaticMarkup(<AgentLogo agent={agent} />)).toMatch(/<path [^>]*d="/)
})
