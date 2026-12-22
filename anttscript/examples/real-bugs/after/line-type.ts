import { ensures, requires } from "anttscript";

export interface Line { readonly type: "straight" | "elbow"; readonly version: number }

/** Switches a line's type. `earlier` is the copy kept from when it last had the other type. */
export function switchType(line: Line, earlier: Line | null): Line {
  requires(earlier === null || earlier.type !== line.type);
  ensures<Line>({
    switched: r => r.type !== line.type,
    everyChangeIsNewer: r => r.version > line.version,
  });
  if (earlier) return { ...earlier, version: Math.max(earlier.version, line.version) + 1 };
  return { type: line.type === "elbow" ? "straight" : "elbow", version: line.version + 1 };
}
