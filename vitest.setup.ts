// Node 22 lacks ES2025 Promise.try, which pdfjs-dist 6.x requires internally.
if (typeof (Promise as { try?: unknown }).try !== "function") {
  Object.defineProperty(Promise, "try", {
    configurable: true,
    writable: true,
    value<T, A extends unknown[]>(
      fn: (...args: A) => T | PromiseLike<T>,
      ...args: A
    ): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        try {
          resolve(fn(...args));
        } catch (err) {
          reject(err);
        }
      });
    },
  });
}
