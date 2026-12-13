// 정리하지 않은 인용 (명세 87 PR 4): 노트 · 원고가 인용한 논문 가운데 문헌노트도 개념노트 출처도 없는 것
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { UnsummarizedCites } from '@rw/core/contract/papers'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'
import { unsummarizedLine } from './mcpTextReads.js'
import { conceptFileOf } from '@rw/core'

useSampleApp()

const keys = async (): Promise<string[]> => {
  const res = await app.inject({ method: 'GET', url: `${R}/citations/unsummarized` })
  expect(res.statusCode).toBe(200)
  return (res.json() as UnsummarizedCites).items.map((i) => i.key).sort()
}

describe('정리하지 않은 인용', () => {
  it('인용만 하고 정리하지 않은 논문을 돌려주고, 문헌노트 · 개념노트 출처가 생기면 뺀다', async () => {
    const lib = path.join(tmp, 'cite-library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    app.registry.setLibrary(lib)
    fs.writeFileSync(path.join(repo, 'refs.bib'), [
      '@article{alphaA, title={Alpha paper on discharging}, author={Ada, A.}, year={2021}}',
      '@article{betaB, title={Beta paper on reducibility}, author={Bea, B.}, year={2022}}',
      '@article{gammaC, title={Gamma}, author={Cid, C.}, doi={10.1000/gamma}, year={2023}}',
    ].join('\n') + '\n')
    fs.mkdirSync(path.join(repo, 'workbench/notes/cites'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'workbench/notes/cites/note.md'), '# Cites\n\nSee [@alphaA; @betaB] and [@gammaC].\n')
    fs.appendFileSync(path.join(repo, 'workbench/notes/kempe-chains/main.tex'), '\nAs in \\cite{deltaD, alphaA}.\n')

    expect(await keys()).toEqual(['alphaA', 'betaB', 'deltaD', 'gammaC'])
    const all = (await app.inject({ method: 'GET', url: `${R}/citations/unsummarized` })).json() as UnsummarizedCites
    expect(all.items.find((i) => i.key === 'alphaA')).toEqual({ key: 'alphaA', title: 'Alpha paper on discharging', files: expect.arrayContaining(['workbench/notes/cites/note.md', 'workbench/notes/kempe-chains/main.tex']) })
    // bib에 없는 키도 정리하지 않은 것으로 보인다 (제목 없이)
    expect(all.items.find((i) => i.key === 'deltaD')).not.toHaveProperty('title')

    // 1. 문헌노트를 만들면 빠진다
    const made = await app.inject({ method: 'POST', url: '/api/library/papers', payload: { rid: 'sample-research', key: 'alphaA' } })
    expect(made.statusCode, made.body).toBe(200)
    expect(await keys()).toEqual(['betaB', 'deltaD', 'gammaC'])

    // 2. 개념노트 sources:에 키가 있으면 빠진다. 키가 달라도 같은 논문(DOI)이면 빠진다
    fs.writeFileSync(path.join(lib, 'references.bib'), '@article{gammaLib, title={Gamma}, author={Cid, C.}, doi={10.1000/GAMMA}, year={2023}}\n')
    const c = (await app.inject({ method: 'POST', url: '/api/library/concepts', payload: { title: 'Cite summary check' } })).json() as { id: string }
    const file = path.join(lib, conceptFileOf(c.id))
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^---\n/, '---\nsources: [betaB, gammaLib]\n'))
    expect(await keys()).toEqual(['deltaD'])
  })

  it('project_status 요약의 한 줄: 수와 키 앞 10개', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ key: `k${i + 1}`, files: ['a.md'] }))
    expect(unsummarizedLine(items.slice(0, 2))).toBe('정리하지 않은 인용 2개: k1, k2 (문헌노트 papers/<키>.md나 개념노트 sources:로 정리)')
    expect(unsummarizedLine(items)).toMatch(/^정리하지 않은 인용 12개: k1, .*, k10 … \(/)
  })
})
