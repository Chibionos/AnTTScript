/** Keeps the page still while a sheet is dragged. */
export function holdPage(sheet: HTMLElement): () => void {
  const hold = (e: TouchEvent) => { e.preventDefault(); };
  sheet.addEventListener("touchmove", hold, { passive: false });
  return () => sheet.removeEventListener("touchmove", hold);
}
