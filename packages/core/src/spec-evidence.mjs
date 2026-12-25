// 완료 조건의 근거가 진짜인지 본다 (명세 133 「완료의 뜻」, spec-doc.mjs에서 나눔). 설치 없이 도는 `pnpm agent:dev-status`도 쓴다
const FILE_EXT = /\.(?:ts|tsx|js|mjs|cjs|json|md|png|jpe?g|gif|svg|webp|css|ya?ml|sh|html|txt|py|toml|lean|tex|pdf)$/i
/**
 * 근거가 가리키는 것이 진짜인가 (명세 133 「완료의 뜻」). 적은 PR은 모두 이 저장소의 main에 합쳐졌고, 적은 그림 · 파일은 모두 저장소에 있어야 한다. 그런 것이 하나는 있어야 한다.
 * real = { merged(번호), has(경로) }: 받아 둔 main의 git 기록(제목 끝의 「(#번호)」)과 파일 목록이다. GitHub를 읽지 않아, 연결이 없어도 완료가 되돌아가지 않는다.
 * 경로가 아닌 말(`pnpm test`, 시험 이름)과 다른 곳의 주소는 보지 않는다
 */
export function realEvidence(v, real, file = '') {
  const prs = [...v.matchAll(/(?:(?<![\w/&])#|\/pull\/)(\d+)\b/g)].map((m) => Number(m[1]))
  const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : ''
  const paths = [...v.matchAll(/`([^`]+)`|\]\(([^)\s]+)\)/g)].flatMap((m) => {
    const raw = (m[1] ?? m[2]).trim().replace(/[#?].*$/, '').replace(/:\d+(?:[-:]\d+)?$/, '')
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || !/^(?:\.{1,2}\/)*[\w@.~+-]+(?:\/[\w@.~+-]+)*\/?$/.test(raw) || !(raw.endsWith('/') || FILE_EXT.test(raw))) return []
    // 링크는 그 명세의 자리에서, 나머지는 저장소의 맨 위에서 읽는다
    const parts = []
    for (const one of (m[2] !== undefined || raw.startsWith('.') ? `${dir}/${raw}` : raw).split('/')) { if (one === '..') parts.pop(); else if (one !== '.' && one) parts.push(one) }
    return [{ raw, path: parts.join('/') + (raw.endsWith('/') ? '/' : '') }]
  })
  return prs.every((n) => real.merged(n)) && paths.every((x) => real.has(x.path) || real.has(x.raw)) && prs.length + paths.length > 0
}

/** main에 합친 PR 번호들과 파일 목록으로 만든다. 폴더(끝이 /)는 그 아래 파일이 있으면 있고, 폴더 없이 적은 파일 이름은 어느 폴더에든 있으면 있다 */
export function realFrom(merged, files) {
  const prs = new Set(merged), all = new Set(files), names = new Set(), dirs = new Set()
  for (const f of all) { const parts = f.split('/'); names.add(parts.at(-1)); for (let i = 1; i < parts.length; i++) dirs.add(`${parts.slice(0, i).join('/')}/`) }
  const real = { merged: (n) => prs.has(n), has: (p) => all.has(p) || dirs.has(p.endsWith('/') ? p : `${p}/`) || (!p.includes('/') && names.has(p)), points: (v, file) => realEvidence(v, real, file) }
  return real
}
