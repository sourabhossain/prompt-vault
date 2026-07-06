// Serializes all storage writes in the service worker. Every write runs through
// enqueue(), so concurrent read-modify-write operations (e.g. usage bumps from several
// tabs at once) execute one at a time in FIFO order and cannot clobber each other.

let tail: Promise<unknown> = Promise.resolve();

export function enqueue<T>(task: () => Promise<T>): Promise<T> {
  // Chain onto the tail regardless of whether the previous task resolved or rejected.
  const result = tail.then(task, task);
  // Keep the chain alive: the tail must never reject, or all future tasks would skip.
  tail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
