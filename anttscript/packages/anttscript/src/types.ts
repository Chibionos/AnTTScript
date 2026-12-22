// The typed forms. Each promise is an ordinary typed call, so the editor
// completes it, tsc checks it and a rename updates it.
import type { ReactNode } from "react";

export type Rules<T> = { readonly [name: string]: (value: T) => boolean };
export type Ghost<T> = { readonly __ghost: T };
export interface Viewer { readonly id: string }

declare const tag: unique symbol;
/** A value that has to be used exactly once, such as a payment to send. */
export type Once<T> = { readonly [tag]: "once"; readonly __value: T };
/** A value that may be thrown away, and never used twice. */
export type AtMostOnce<T> = { readonly [tag]: "at most once"; readonly __value: T };
/** A value you may use only until the function you lent it to returns. */
export type Borrowed<T> = T & { readonly [tag]?: "borrowed" };
/** What can cross to a worker or from a server to the browser. Anything else becomes `never`. */
export type Sendable<T> = T extends string | number | boolean | bigint | null | undefined | Date | RegExp ? T
  : T extends (...args: never[]) => unknown ? never : T extends symbol ? never
  : T extends ReadonlyMap<infer K, infer V> ? ReadonlyMap<Sendable<K>, Sendable<V>> : T extends ReadonlySet<infer V> ? ReadonlySet<Sendable<V>>
  : { [K in keyof T]: Sendable<T[K]> };

/** What a function does besides returning a value. */
export type Effect = "network" | "storage" | "clock" | "random" | "timer" | "page" | "log";
/** One call that a function made through an argument it was given. */
export interface Call { readonly name: string; readonly args: readonly unknown[] }

export type ColorToken = "surface" | "panel" | "text" | "muted" | "faint" | "primary" | "onPrimary" | "danger" | "onDanger" | "quiet" | "onQuiet";
export type RadiusToken = "none" | "sm" | "md" | "lg";

/** One state to draw for reviewers and AI. */
export interface Look<P> {
  props: P;
  width: number;
  themes?: readonly ("light" | "dark")[];
  /** Put the pointer on this part first. */
  hover?: string;
  /** Focus this part first. */
  focus?: string;
}
export interface PartStyle { background?: ColorToken; color?: ColorToken; radius?: RadiusToken }

/** The parts of a component, where the browser put them at one width. */
export interface Screen {
  readonly width: number;
  readonly height: number;
  has(part: string): boolean;
  /** The part is drawn, and all of it is inside the screen from side to side. */
  inside(part: string): boolean;
  /** Something else is drawn on top of the part. */
  covered(part: string): boolean;
  box(part: string): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null;
}

export interface Contract<P> {
  /** Named states to draw. No picture is stored. */
  looks?: { readonly [name: string]: Look<P> };
  /** The exact token for each named part, in every look and theme. */
  styles?: { readonly [part: string]: PartStyle };
  /** Rules that hold at every whole-pixel width in the range. */
  layout?: {
    width: readonly [from: number, to: number];
    /** Sizes to assume for a part, which the checker tries at both ends. */
    trusted?: { readonly [part: string]: readonly [min: number, max: number] };
    promises: { readonly [name: string]: (screen: Screen) => boolean };
  };
}
export interface Contracted<P> { readonly view: (props: P) => ReactNode; readonly contract: Contract<P> }
