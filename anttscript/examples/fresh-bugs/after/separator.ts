import { law } from "anttscript";

export const group = (digits: string, separator: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, () => separator);
law("groupsAreJoinedByTheSeparator", (separator: string) => group("1234567", separator) === ["1", "234", "567"].join(separator));
