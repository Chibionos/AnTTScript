import { law } from "anttscript";

const theme = { text: [142, 142, 142], muted: [170, 168, 160], page: [250, 249, 246] } as const;
type Color = readonly [number, number, number];
const light = (c: Color): number => c.map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: Color, b: Color): number => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

law("text is readable on the page", () => contrast(theme.text, theme.page) >= 4.5);
law("muted text is too", () => contrast(theme.muted, theme.page) >= 4.5);
