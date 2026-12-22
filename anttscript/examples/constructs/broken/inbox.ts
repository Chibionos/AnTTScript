import { assume, ensures } from "anttscript";

export interface Mail { readonly at: number; readonly unread: boolean }
/** The newest unread mail. */
export function newestUnread(mail: readonly Mail[]): Mail | null {
  ensures<Mail | null>({ newest: r => mail.every(m => !m.unread || (r !== null && r.at >= m.at)) });
  return mail.find(m => m.unread) ?? null;
}
