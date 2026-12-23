// The typed forms. Each promise is an ordinary typed call, so the editor
// completes it, tsc checks it and a rename updates it.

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
  /** How many lines the part's text takes, in the font the browser used. */
  lines(part: string): number;
  box(part: string): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null;
}

/**
 * A part is named by its `data-part` or `data-testid`, by a CSS selector such as
 * `#menu` or `[role=listbox]`, or by what a screen reader calls it, such as `Save`.
 */
export interface Person {
  press(part: string): void;
  /** Replaces what the box holds, one letter at a time. */
  type(part: string, text: string): void;
  /** Pastes at once, as `onPaste` and then as text. */
  paste(part: string, text: string): void;
  /** Presses a key in whatever has the focus. `held` is a key that repeats, and `composing` is one that belongs to an input method. */
  key(key: string, how?: { shift?: boolean; ctrl?: boolean; alt?: boolean; meta?: boolean; composing?: boolean; held?: boolean }): void;
  focus(part: string): void;
  hover(part: string): void;
  /** Lets time pass, so that timers run. */
  wait(ms: number): void;
}
/** The component on a page, as a person finds it. */
export interface Page {
  has(part: string): boolean;
  /** For a part that should never be there. A rule about a part that never shows up isn't kept, it is not checked, and this says that its absence is the point. */
  absent(part: string): boolean;
  count(part: string): number;
  text(part: string): string;
  /** The text of every part that fits, in order. */
  texts(part: string): string[];
  value(part: string): string;
  checked(part: string): boolean | "mixed";
  /** Whether it is `disabled` or `aria-disabled`. */
  disabled(part: string): boolean;
  /** An attribute, or null when it isn't there. */
  attr(part: string, name: string): string | null;
  /** Whether the focus is on this part or inside it. */
  focused(part: string): boolean;
}
/** How a component behaves over time, in any order of use. */
export interface Life<P> {
  /** The props it can start with. Functions in them are watched. */
  starts: { readonly [name: string]: P };
  /** What a person can do. An act that can't be done, because its part isn't there, is skipped. */
  acts?: { readonly [name: string]: ((person: Person) => void) | { readonly props: Partial<P> } };
  /** Rules that hold at the start and after every act. `acts` names what was done so far, the latest last, and `start` names the start. */
  keeps?: { readonly [name: string]: (page: Page, acts: readonly string[], start: string) => boolean };
  /** Rules about the calls it makes through its props, whatever their names. */
  calls?: { readonly [name: string]: (log: readonly Call[], start: string) => boolean };
  /** Built-in rules that don't apply to this component, each with the reason. */
  except?: { readonly [K in LifeRule]?: string };
}
/** Held for every component, with nothing written. */
export type LifeRule = "ids" | "references" | "focus" | "errors" | "twice" | "hidden" | "server" | "leftovers";

export interface Contract<P> {
  /** What holds however it is used. This part needs no browser. */
  life?: Life<P>;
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
  /** What only a browser's own drawing and touch can show, in the first look that has the part. */
  browser?: {
    /** Parts that a finger can drag sideways, without the page taking the drag as scrolling. */
    draggable?: readonly string[];
    /** Parts whose drawn pixels sit in the middle of another part, at each zoom. */
    centered?: { readonly [part: string]: string };
    /** Default 1, 1.25, 1.5 and 2. */
    zooms?: readonly number[];
  };
  /** What only a person can say about how it looks. Their word stands until the component, its fonts or its tokens change. */
  taste?: { readonly [name: string]: string };
}
export interface Contracted<P> { readonly view: (props: P) => unknown; readonly contract: Contract<P> }
