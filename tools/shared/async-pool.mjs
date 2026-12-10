/**
 * 轻量受控并发映射工具（严格保持输入顺序、遇首个异常停止派发并向上抛出）。
 *
 * @template T, R
 * @param {readonly T[]} items
 * @param {number} concurrency
 * @param {(item: T, index: number) => Promise<R>} mapper
 * @returns {Promise<R[]>}
 */
export async function mapWithConcurrency(items, concurrency, mapper) {
  const list = Array.isArray(items) ? items : Array.from(items ?? []);
  if (list.length === 0) return [];
  const limit = Math.max(1, Math.min(Math.floor(Number(concurrency) || 1), list.length));
  const results = new Array(list.length);
  let nextIdx = 0;
  let aborted = false;

  const worker = async () => {
    while (!aborted) {
      const idx = nextIdx;
      if (idx >= list.length) break;
      nextIdx += 1;
      try {
        results[idx] = await mapper(list[idx], idx);
      } catch (err) {
        aborted = true;
        throw err;
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
