if (typeof Promise.try !== "function") {
  Promise.try = function <T, Args extends unknown[]>(
    fn: (...args: Args) => T | PromiseLike<T>,
    ...args: Args
  ): Promise<Awaited<T>> {
    return new Promise<Awaited<T>>((resolve) =>
      resolve(fn(...args) as Awaited<T>)
    );
  };
}

const proto = Uint8Array.prototype as Uint8Array & { toHex?: () => string };
if (typeof proto.toHex !== "function") {
  proto.toHex = function toHex(this: Uint8Array): string {
    return Array.from(this, (b) => b.toString(16).padStart(2, "0")).join("");
  };
}
