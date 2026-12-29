// 에이전트 지침의 첫 화면 (명세 133 C20 · C28): 왼쪽 하위 줄과 상자의 이름 · 차례가 같고, 상자의 제목은 글에서 온다
import fs from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AGENT_ENVS, type AgentEnvironments, type GuideDoc } from '@rw/core/contract/agentEnvironments'
import { AgentGuideHome, GuideBundlePage } from './AgentEnvironments'
import { bundleName, guideSubs, shortLength } from './agentGuideNames'
import { lockGroupName } from './ProtectedPaths'

const doc = (path: string, title: string, about: string | null = null): GuideDoc => ({ path, title: { ko: title, en: title }, summary: { ko: `${title} 요약`, en: `${title} summary` }, envs: ['app'], about })
const data: AgentEnvironments = {
  envs: AGENT_ENVS.map((id) => ({ id, files: 3, chars: id === 'outside' ? null : 23_100, tokens: id === 'outside' ? null : 7000 })),
  docs: { agents: doc('AGENTS.md', 'AGENTS-TITLE'), forms: [doc('.agents/forms/README.md', 'FORM-ALL'), { ...doc('.agents/forms/a.md', 'FORM-A'), group: { ko: '갈래 하나', en: 'Group one' } }, { ...doc('.agents/forms/b.md', 'FORM-B'), group: { ko: '갈래 하나', en: 'Group one' } }, doc('.agents/forms/names.md', 'FORM-NAMES')], rules: [doc('.agents/rules/a.md', 'RULE-TITLE')], skills: [doc('.agents/skills/s/SKILL.md', 's')], design: doc('x/design.md', 'DESIGN-TITLE'), manage: [doc('.agents/reference/r.md', 'REF-TITLE')], about: [doc('docs/about/a/b.md', 'ABOUT-TITLE', 'a/b')] },
}
const titles = (html: string) => [...html.matchAll(/kcard-title"[^>]*>([^<]+)</g)].map((m) => m[1])

describe('에이전트 지침의 첫 화면', () => {
  const html = renderToStaticMarkup(<AgentGuideHome data={data} onOpen={() => undefined} />)
  it('왼쪽 하위 줄은 첫 화면의 처음 상자들과 이름 · 차례가 같다 (C28)', () => {
    const subs = guideSubs(data).map((s) => s.name)
    expect(subs).toHaveLength(7)
    expect(subs.slice(0, 2)).toEqual(['AGENTS-TITLE', bundleName('forms')])
    expect(titles(html).slice(0, subs.length)).toEqual(subs)
  })
  it('글의 상자는 글에서 읽은 제목을 보이고, 화면 코드에 글의 이름이 없다 (C20)', () => {
    expect(titles(html)).toEqual(expect.arrayContaining(['AGENTS-TITLE', 'DESIGN-TITLE', 'ABOUT-TITLE']))
    expect(titles(renderToStaticMarkup(<GuideBundlePage id="rules" data={data} onOpen={() => undefined} />))).toEqual(['RULE-TITLE'])
    const code = ['AgentEnvironments.tsx', 'agentGuideNames.ts'].map((f) => fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')).join('\n')
    for (const name of ['Core principles', 'Development principles', 'Management policy', '디자인 원칙\'', '지침이 전달되는 길', '규칙 목록', '규칙을 다시 보는 법']) expect(code).not.toContain(name)
    // 묶음의 이름은 목차에서 온다
    expect(titles(html)).toEqual(expect.arrayContaining((['rules', 'skills', 'manage'] as const).map(bundleName)))
  })
  it('양식 묶음은 갈래마다 나누고, 잠긴 양식에만 자물쇠를 보인다 (12/25 사용자 결정)', () => {
    const page = renderToStaticMarkup(<GuideBundlePage id="forms" data={data} locked={(p) => p === '.agents/forms/b.md'} onOpen={() => undefined} />)
    expect(titles(page)).toEqual(['FORM-ALL', 'FORM-A', 'FORM-B', 'FORM-NAMES'])
    expect(page.split('갈래 하나')).toHaveLength(2)
    const cards = page.split('<li').slice(1)
    expect(cards.map((c) => c.includes('data-ui="잠김"'))).toEqual([false, false, true, false])
  })
  it('관리자 앱이 아니면 앱을 쓰는 환경 셋과 내 글만 보인다 (12/28)', () => {
    const mine = { projects: [{ id: 'p', title: 'PROJECT' }], library: [{ file: 'README.md', title: 'LIBRARY' }] }
    const home = titles(renderToStaticMarkup(<AgentGuideHome data={data} admin={false} mine={mine} onOpen={() => undefined} />))
    expect(home).toEqual([...guideSubs(data, false).map((s) => s.name), '공통 규칙', '프로젝트 규칙', 'README.md'])
    expect(guideSubs(data, false).map((s) => s.key)).toEqual(['central', 'project', 'library'])
    // 관리자 앱에도 내 글은 있고, 라이브러리가 없으면 그 절이 없다
    const admin = titles(renderToStaticMarkup(<AgentGuideHome data={data} mine={{ ...mine, library: [] }} onOpen={() => undefined} />))
    expect(admin).toEqual(expect.arrayContaining(['AGENTS-TITLE', '공통 규칙', 'DESIGN-TITLE']))
    expect(admin).not.toContain('README.md')
  })
  it('앱 밖 개발은 길이를 적지 않는다', () => {
    expect(html.match(/늘 받는 길이/g)).toHaveLength(4)
    expect([shortLength(23_100), shortLength(7_431), shortLength(80)]).toEqual(['2.3만 자', '7.4천 자', '80자'])
  })
})

it('잠긴 글 목록의 갈래는 짧은 한국어로, 모르는 갈래는 적힌 글 그대로', () => {
  const rule = fs.readFileSync(new URL('../../../.agents/rules/development.md', import.meta.url), 'utf8')
  const lines = rule.split('\n').filter((l) => /^\s*- .*`(\.agents\/rules\/|\.agents\/goals\/|scripts\/ci\/|~\/\.config\/research-workspace\/)`/.test(l))
  expect(lines.length).toBeGreaterThanOrEqual(4)
  const names = lines.slice(0, 4).map((l) => lockGroupName({ ko: 'LONG', en: 'LONG', paths: [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!) }))
  expect(names).toEqual(['지침과 원칙', '목표 · 결정 · 관리 글', 'CI와 검사', '이 컴퓨터의 설정과 앱 폴더'])
  expect(lockGroupName({ ko: '새 갈래', en: 'New', paths: ['x/'] })).toBe('새 갈래')
})
