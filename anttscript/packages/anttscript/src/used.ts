// `once` and `lend` with their rules switched on, for development and for the
// checker. The production build passes the value straight through.
import type { AtMostOnce, Borrowed, Once } from "./types.ts";

export class UsedTwice extends Error { override name = "UsedTwice"; }
export class LoanOver extends Error { override name = "LoanOver"; }

class Box { value: unknown; used = false; constructor(value: unknown) { this.value = value; } }
export function once<T>(value: T): Once<T> { return new Box(value) as unknown as Once<T>; }
export function atMostOnce<T>(value: T): AtMostOnce<T> { return new Box(value) as unknown as AtMostOnce<T>; }
export function take<T>(value: Once<T> | AtMostOnce<T>): T {
  const box = value as unknown as Box;
  if (!(box instanceof Box)) return value as unknown as T;
  if (box.used) throw new UsedTwice("this value was used already");
  box.used = true;
  return box.value as T;
}

/** Everything reached through the loan stops working when the loan ends. */
export function lend<T, R>(value: T, use: (borrowed: Borrowed<T>) => R): R {
  let open = true;
  const seen = new WeakMap<object, object>(), real = new WeakMap<object, object>();
  const check = () => { if (!open) throw new LoanOver("this was only lent, and the loan is over"); };
  const wrap = (v: unknown): any => {
    if ((typeof v !== "object" && typeof v !== "function") || v === null) return v;
    const old = seen.get(v);
    if (old) return old;
    const p = new Proxy(v, {
      get(t, k) {
        check();
        const x = Reflect.get(t, k, t), d = Reflect.getOwnPropertyDescriptor(t, k);
        // A frozen field has to come back as it is, or JavaScript refuses the read.
        return d && !d.configurable && !d.writable && "value" in d ? x : wrap(x);
      },
      set(t, k, x) { check(); return Reflect.set(t, k, real.get(x as object) ?? x, t); },
      apply(t, self, args) {
        check();
        // Built-in objects refuse a stand-in for themselves. Lists don't, and theirs must keep handing out loans.
        const raw = real.get(self as object), on = Array.isArray(raw) ? self : raw ?? self;
        return wrap(Reflect.apply(t as (...a: unknown[]) => unknown, on, Array.isArray(raw) ? args : args.map(a => real.get(a as object) ?? a)));
      },
      deleteProperty(t, k) { check(); return Reflect.deleteProperty(t, k); },
      has(t, k) { check(); return Reflect.has(t, k); },
      ownKeys(t) { check(); return Reflect.ownKeys(t); },
    });
    seen.set(v, p); real.set(p, v);
    return p;
  };
  try {
    const r = use(wrap(value));
    if (r instanceof Promise) throw new LoanOver("a loan can't last across an await");
    return r;
  } finally { open = false; }
}
