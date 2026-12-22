import { contract } from "anttscript";
import { TagGroup } from "./TagGroup.tsx";

const tags = ["red", "blue"];
export default contract(TagGroup, {
  life: {
    starts: { one: { tags, multiple: false, onChange: () => {} }, many: { tags, multiple: true, onChange: () => {} } },
    acts: { red: p => p.press("red"), blue: p => p.press("blue"), many: { props: { multiple: true } }, one: { props: { multiple: false } } },
    calls: { picksRealTags: log => log.every(c => c.args[0] === null || [c.args[0]].flat().every(t => tags.includes(t as string))) },
  },
});
