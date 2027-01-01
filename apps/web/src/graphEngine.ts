/**
 * 지식 지도를 그리는 라이브러리. `import('./graphEngine')`으로만 쓴다 (KnowledgeGraph.tsx).
 * @sigma/node-image는 읽히는 순간 WebGL을 찾고, 없으면 오류를 던진다.
 * 정적으로 import하면 WebGL이 없는 브라우저에서 앱 전체가 빈 화면이 된다 (2027-01-02 피드백).
 */
export { default as Graph } from 'graphology'
export { default as Sigma } from 'sigma'
export { createNodeImageProgram } from '@sigma/node-image'
