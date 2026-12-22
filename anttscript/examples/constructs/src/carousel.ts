import { exact, requires } from "anttscript";

export function nextSlide(slides: readonly string[], at: number): string {
  exact();
  requires(Number.isInteger(at) && 0 <= at && at < slides.length);
  return slides[(at + 1) % slides.length]!;
}
