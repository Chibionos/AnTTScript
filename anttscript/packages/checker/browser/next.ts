// Stands in for the parts of Next.js that need its own server or build. A link
// or a router notes where it was asked to go and changes the address, and
// nothing is loaded. The checker puts these in place of `next/link` and so on.
import * as React from "react";

type Out = { note(name: string, args: unknown[]): void; url: string; tell: Set<() => void> };
const G = globalThis as unknown as { __ANTT_NEXT__?: Out };
const out = (): Out => (G.__ANTT_NEXT__ ??= { note() {}, url: "/", tell: new Set() });
const at = (url: string) => new URL(url, "http://localhost");
const plain = (href: any): string => {
  if (typeof href === "string") return href;
  const q = typeof href?.query === "string" ? href.query : new URLSearchParams(Object.entries(href?.query ?? {}).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).filter(x => x != null).map(x => [k, String(x)] as [string, string]))).toString();
  return `${href?.pathname ?? ""}${q ? `?${q.replace(/^\?/, "")}` : ""}${href?.hash ?? ""}`;
};
function go(how: "push" | "replace", href: unknown): void {
  const o = out(), to = plain(href), u = new URL(to, at(o.url));
  o.note(`router.${how}`, [to]);
  if (u.origin !== "http://localhost") return;
  o.url = u.pathname + u.search + u.hash;
  if (typeof history !== "undefined") history[how === "push" ? "pushState" : "replaceState"](null, "", o.url);
  for (const f of [...o.tell]) f();
}
const note = (name: string) => (...args: unknown[]) => out().note(`router.${name}`, args);
const useUrl = () => React.useSyncExternalStore(f => { const o = out(); o.tell.add(f); return () => { o.tell.delete(f); }; }, () => out().url, () => out().url);

const router = { push: (h: unknown) => go("push", h), replace: (h: unknown) => go("replace", h), back: note("back"), forward: note("forward"), refresh: note("refresh"), prefetch: () => undefined };
export const useRouter = () => router;
export const usePathname = () => at(useUrl()).pathname;
export const useSearchParams = () => { const s = at(useUrl()).search; return React.useMemo(() => new URLSearchParams(s), [s]); };
const none = Object.freeze({});
export const useParams = () => none;
export const useSelectedLayoutSegment = () => null;
const noSegments: string[] = [];
export const useSelectedLayoutSegments = () => noSegments;
export const useServerInsertedHTML = () => undefined;
export const ReadonlyURLSearchParams = URLSearchParams;
export const RedirectType = { push: "push", replace: "replace" };
const stop = (name: string) => (...args: unknown[]): never => { out().note(name, args); throw Object.assign(new Error(`${name} was called while drawing`), { digest: name }); };
export const redirect = stop("redirect"), permanentRedirect = stop("permanentRedirect"), notFound = stop("notFound"), forbidden = stop("forbidden"), unauthorized = stop("unauthorized");
export const unstable_rethrow = () => undefined;
export const unstable_isUnrecognizedActionError = () => false;

/** `next/router`, from before the App Router. */
export function useOldRouter() { const u = at(useUrl()); return { ...router, route: u.pathname, pathname: u.pathname, asPath: u.pathname + u.search + u.hash, query: Object.fromEntries(u.searchParams), basePath: "", isReady: true, isFallback: false, isPreview: false, reload: note("reload"), beforePopState() {}, events: { on() {}, off() {}, emit() {} } }; }
export const oldRouter = { ...router, events: { on() {}, off() {}, emit() {} } };
export const withRouter = (C: any) => (p: any) => React.createElement(C, { ...p, router: useOldRouter() });

export const Link = React.forwardRef(function Link({ href, replace, scroll, shallow, prefetch, locale, passHref, legacyBehavior, as, onNavigate, children, ...rest }: any, ref: any) {
  const to = plain(as ?? href), child = legacyBehavior ? React.Children.only(typeof children === "string" ? React.createElement("a", null, children) : children) as any : null;
  const onClick = (e: any) => {
    (child ? child.props.onClick : rest.onClick)?.(e);
    const target = e.currentTarget?.getAttribute?.("target");
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (target && target !== "_self") || rest.download !== undefined) return;
    e.preventDefault();
    let kept = false;
    onNavigate?.({ preventDefault() { kept = true; } });
    if (!kept) go(replace ? "replace" : "push", to);
  };
  if (child) return React.cloneElement(child, { ref, onClick, ...(passHref || child.type === "a" ? { href: to } : {}) });
  return React.createElement("a", { ...rest, ref, href: to, onClick }, children);
});
export const useLinkStatus = () => ({ pending: false });

const source = (src: any): string => (typeof src === "string" ? src : src?.src ?? src?.default?.src ?? "");
const image = ({ src, fill, priority, preload, quality, placeholder, blurDataURL, loader, unoptimized, overrideSrc, onLoadingComplete, layout, objectFit, ...rest }: any) => ({ ...(typeof src === "object" ? { width: src?.width, height: src?.height } : {}), ...rest, src: source(src), ...(fill ? { width: undefined, height: undefined, style: { position: "absolute", inset: 0, width: "100%", height: "100%", ...rest.style } } : {}) });
export const Image = React.forwardRef((p: any, ref: any) => React.createElement("img", { ...image(p), ref }));
export const getImageProps = (p: any) => ({ props: image(p) });

/** Loads on the spot, and shows `loading` until then. */
export function dynamic(load: any, options: any = {}) {
  const o = typeof load === "function" ? options : { ...load, ...options }, from = typeof load === "function" ? load : o.loader, Waiting = o.loading ?? (() => null);
  const Loaded = React.lazy(async () => { const m = typeof from === "function" ? await from() : await from; return { default: m?.default ?? m }; });
  return function Dynamic(p: any) {
    const [here, set] = React.useState(o.ssr !== false), wait = React.createElement(Waiting, { isLoading: true, pastDelay: true });
    React.useEffect(() => set(true), []);
    return here ? React.createElement(React.Suspense, { fallback: wait }, React.createElement(Loaded, p)) : wait;
  };
}
export const Nothing = () => null;
export const Form = React.forwardRef(function Form({ action, replace, scroll, prefetch, ...rest }: any, ref: any) {
  if (typeof action === "function") return React.createElement("form", { ...rest, action, ref });
  return React.createElement("form", { ...rest, action, ref, onSubmit: (e: any) => { rest.onSubmit?.(e); if (e.defaultPrevented) return; e.preventDefault(); go(replace ? "replace" : "push", `${action}?${new URLSearchParams(new FormData(e.currentTarget) as any)}`); } });
});
/** A server action. It is noted, and its answer never comes, as on a very slow network. */
export const action = (name: string) => (...args: unknown[]) => { out().note(name, args); return new Promise(() => {}); };
