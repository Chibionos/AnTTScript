/** Keeps the page still while a sheet is dragged. */
export function holdPage(sheet: HTMLElement): () => void {
  const hold = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
  sheet.addEventListener("touchmove", hold, { passive: false });
  return () => sheet.removeEventListener("touchmove", hold);
}
