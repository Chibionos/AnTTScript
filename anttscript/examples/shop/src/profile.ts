import { policy } from "anttscript";
import type { Viewer } from "anttscript";

export interface Profile { readonly owner: string; readonly visibility: "public" | "private"; readonly bio: string }
policy<Profile>({
  bio: (viewer, p) => viewer.id === p.owner || p.visibility === "public",
});
export const card = (viewer: Viewer, p: Profile): { title: string; body: string | null } =>
  ({ title: p.owner, body: viewer.id === p.owner || p.visibility === "public" ? p.bio : null });
