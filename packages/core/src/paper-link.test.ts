import { describe, expect, it } from 'vitest'
import { idKey, paperLinkId } from './paper-link.js'

describe('paperLinkId', () => {
  it('reads the number from arXiv paper addresses', () => {
    for (const url of ['https://arxiv.org/abs/0000.10001', 'http://www.arxiv.org/abs/0000.10001v2', 'https://arxiv.org/pdf/0000.10001v1.pdf', 'https://export.arxiv.org/html/0000.10001v3', 'https://arxiv.org/abs/0000.10001?context=math#comments', 'https://doi.org/10.48550/arXiv.0000.10001']) {
      expect(paperLinkId(url), url).toBe('0000.10001')
    }
    expect(paperLinkId('https://arxiv.org/abs/math/0000001v1')).toBe('math/0000001')
    expect(paperLinkId('https://arxiv.org/abs/math.GT/0000001')).toBe('math.GT/0000001')
  })
  it('reads the DOI from doi.org addresses', () => {
    expect(paperLinkId('https://doi.org/10.0000/Example.2026.022')).toBe('10.0000/Example.2026.022')
    expect(paperLinkId('https://dx.doi.org/10.0000%2Fexample(26)00022-X')).toBe('10.0000/example(26)00022-X')
  })
  it('leaves every other address alone', () => {
    for (const url of ['https://arxiv.org/search/?query=0000.10001', 'https://arxiv.org/list/math/0000001', 'https://arxiv.org/', 'https://doi.org/', 'https://doi.org/%E0%A4%A', 'https://publisher.example/doi/10.0000/example.2026.022', 'https://arxiv.org.example.com/abs/0000.10001', 'https://blog.example/post?u=https://arxiv.org/abs/0000.10001', '#/papers', 'not a url']) {
      expect(paperLinkId(url), url).toBeNull()
    }
  })
})

describe('idKey', () => {
  it('ignores the arXiv version and the case of a DOI', () => {
    expect(idKey('0000.10001v2')).toBe(idKey('0000.10001'))
    expect(idKey('10.0000/Example')).toBe(idKey('10.0000/example'))
  })
})
