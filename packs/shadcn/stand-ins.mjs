/* eslint-disable */
// @ts-nocheck
// Built from anttscript/packages/checker/browser/next.ts in github.com/Chibionos/AnTTScript. Apache License 2.0.
export const contract = (view, contract) => ({ view, contract });
import * as React from "react";
const G = globalThis;
const out = () => G.__ANTT_NEXT__ ??= { note() {
}, url: "/", tell: /* @__PURE__ */ new Set() };
const at = (url) => new URL(url, "http://localhost");
const plain = (href) => {
  if (typeof href === "string") return href;
  const q = typeof href?.query === "string" ? href.query : new URLSearchParams(Object.entries(href?.query ?? {}).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).filter((x) => x != null).map((x) => [k, String(x)]))).toString();
  return `${href?.pathname ?? ""}${q ? `?${q.replace(/^\?/, "")}` : ""}${href?.hash ?? ""}`;
};
function go(how, href) {
  const o = out(), to = plain(href), u = new URL(to, at(o.url));
  o.note(`router.${how}`, [to]);
  if (u.origin !== "http://localhost") return;
  o.url = u.pathname + u.search + u.hash;
  if (typeof history !== "undefined") history[how === "push" ? "pushState" : "replaceState"](null, "", o.url);
  for (const f of [...o.tell]) f();
}
const note = (name) => (...args) => out().note(`router.${name}`, args);
const useUrl = () => React.useSyncExternalStore((f) => {
  const o = out();
  o.tell.add(f);
  return () => {
    o.tell.delete(f);
  };
}, () => out().url, () => out().url);
const router = { push: (h) => go("push", h), replace: (h) => go("replace", h), back: note("back"), forward: note("forward"), refresh: note("refresh"), prefetch: () => void 0 };
export const useRouter = () => router;
export const usePathname = () => at(useUrl()).pathname;
export const useSearchParams = () => {
  const s = at(useUrl()).search;
  return React.useMemo(() => new URLSearchParams(s), [s]);
};
const none = Object.freeze({});
export const useParams = () => none;
export const useSelectedLayoutSegment = () => null;
const noSegments = [];
export const useSelectedLayoutSegments = () => noSegments;
export const useServerInsertedHTML = () => void 0;
export const ReadonlyURLSearchParams = URLSearchParams;
export const RedirectType = { push: "push", replace: "replace" };
const stop = (name) => (...args) => {
  out().note(name, args);
  throw Object.assign(new Error(`${name} was called while drawing`), { digest: name });
};
export const redirect = stop("redirect"), permanentRedirect = stop("permanentRedirect"), notFound = stop("notFound"), forbidden = stop("forbidden"), unauthorized = stop("unauthorized");
export const unstable_rethrow = () => void 0;
export const unstable_isUnrecognizedActionError = () => false;
export function useOldRouter() {
  const u = at(useUrl());
  return { ...router, route: u.pathname, pathname: u.pathname, asPath: u.pathname + u.search + u.hash, query: Object.fromEntries(u.searchParams), basePath: "", isReady: true, isFallback: false, isPreview: false, reload: note("reload"), beforePopState() {
  }, events: { on() {
  }, off() {
  }, emit() {
  } } };
}
export const oldRouter = { ...router, events: { on() {
}, off() {
}, emit() {
} } };
export const withRouter = (C) => (p) => React.createElement(C, { ...p, router: useOldRouter() });
export const Link = React.forwardRef(function Link2({ href, replace, scroll, shallow, prefetch, locale, passHref, legacyBehavior, as, onNavigate, children, ...rest }, ref) {
  const to = plain(as ?? href), child = legacyBehavior ? React.Children.only(typeof children === "string" ? React.createElement("a", null, children) : children) : null;
  const onClick = (e) => {
    (child ? child.props.onClick : rest.onClick)?.(e);
    const target = e.currentTarget?.getAttribute?.("target");
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || target && target !== "_self" || rest.download !== void 0) return;
    e.preventDefault();
    let kept = false;
    onNavigate?.({ preventDefault() {
      kept = true;
    } });
    if (!kept) go(replace ? "replace" : "push", to);
  };
  if (child) return React.cloneElement(child, { ref, onClick, ...passHref || child.type === "a" ? { href: to } : {} });
  return React.createElement("a", { ...rest, ref, href: to, onClick }, children);
});
export const useLinkStatus = () => ({ pending: false });
const source = (src) => typeof src === "string" ? src : src?.src ?? src?.default?.src ?? "";
const image = ({ src, fill, priority, preload, quality, placeholder, blurDataURL, loader, unoptimized, overrideSrc, onLoadingComplete, layout, objectFit, ...rest }) => ({ ...typeof src === "object" ? { width: src?.width, height: src?.height } : {}, ...rest, src: source(src), ...fill ? { width: void 0, height: void 0, style: { position: "absolute", inset: 0, width: "100%", height: "100%", ...rest.style } } : {} });
export const Image = React.forwardRef((p, ref) => React.createElement("img", { ...image(p), ref }));
export const getImageProps = (p) => ({ props: image(p) });
export function dynamic(load, options = {}) {
  const o = typeof load === "function" ? options : { ...load, ...options }, from = typeof load === "function" ? load : o.loader, Waiting = o.loading ?? (() => null);
  const Loaded = React.lazy(async () => {
    const m = typeof from === "function" ? await from() : await from;
    return { default: m?.default ?? m };
  });
  return function Dynamic(p) {
    const [here, set] = React.useState(o.ssr !== false), wait = React.createElement(Waiting, { isLoading: true, pastDelay: true });
    React.useEffect(() => set(true), []);
    return here ? React.createElement(React.Suspense, { fallback: wait }, React.createElement(Loaded, p)) : wait;
  };
}
export const Nothing = () => null;
export const Form = React.forwardRef(function Form2({ action: action2, replace, scroll, prefetch, ...rest }, ref) {
  if (typeof action2 === "function") return React.createElement("form", { ...rest, action: action2, ref });
  return React.createElement("form", { ...rest, action: action2, ref, onSubmit: (e) => {
    rest.onSubmit?.(e);
    if (e.defaultPrevented) return;
    e.preventDefault();
    go(replace ? "replace" : "push", `${action2}?${new URLSearchParams(new FormData(e.currentTarget))}`);
  } });
});
export const action = (name) => (...args) => {
  out().note(name, args);
  return new Promise(() => {
  });
};
