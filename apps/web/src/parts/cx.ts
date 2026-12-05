/** 클래스 이름 잇기: 거짓인 것은 뺀다 */
export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ')
