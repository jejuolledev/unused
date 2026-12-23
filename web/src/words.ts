/** "1 class", "2 classes". One place, so no screen says "1 classes". */
export const count = (n: number | bigint, one: string) =>
  `${n} ${Number(n) === 1 ? one : one.endsWith("s") ? `${one}es` : `${one}s`}`;
