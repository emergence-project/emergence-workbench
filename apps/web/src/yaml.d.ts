/** vite.config.ts의 yamlData가 읽어 준 값. 모양은 불러오는 쪽이 확인한다 */
declare module '*.yaml' {
  const data: unknown
  export default data
}
