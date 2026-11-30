import { HTML_BLUEPRINT } from "./ict-exam";
export type QuickCompletion = { label: string; start: number; end: number; text: string };
const tags = ["html", "head", "title", "body", "h1", "h2", "h3", "h4", "h5", "h6", "p", "a", "img", "br", "hr", "div", "span", "strong", "em", "ul", "li"];
const voidTags = new Set(["img", "br", "hr"]);
/** Small, synchronous completion set for phones; no editor runtime or workers. */
export function quickHtmlCompletions(value: string, offset: number): QuickCompletion[] {
  const before = value.slice(0, offset);
  if (before.lastIndexOf("<!--") > before.lastIndexOf("-->")) return [];
  const blueprint = before.match(/(?:^|\n)\s*(!|html:5)$/);
  if (blueprint?.[1]) return [{ label: "! — HTML5 document", start: offset-blueprint[1].length, end: offset, text: HTML_BLUEPRINT }];
  const opening = before.match(/<([a-z][a-z0-9]*)?$/i);
  if (!opening) {
    const style = before.match(/\bstyle\s*=\s*["']([^"']*)$/i);
    if (style) {
      const declaration=(style[1] ?? "").split(";").pop() ?? "";
      if (declaration.includes(":")) return [];
      const prefix=declaration.trim().toLowerCase();
      return ["color", "background-color", "text-align", "font-size", "font-weight"].filter(property=>property.startsWith(prefix)).map(property=>({label:property,start:offset-prefix.length,end:offset,text:`${property}: $0;`}));
    }
    const tag = before.match(/<([a-z][a-z0-9]*)\b[^<>]*\s([a-z-]*)$/i);
    if (!tag || tag[2] === undefined || (tag[0].match(/"/g) ?? []).length%2 || (tag[0].match(/'/g) ?? []).length%2) return [];
    const attributes = tag[1]?.toLowerCase() === "img" ? ["src", "style"] : tag[1]?.toLowerCase() === "a" ? ["href", "style"] : ["style"];
    return attributes.filter(attribute=>attribute.startsWith(tag[2]!.toLowerCase())).map(attribute=>({label:attribute,start:offset-tag[2]!.length,end:offset,text:`${attribute}="$0"`}));
  }
  const prefix = (opening[1] ?? "").toLowerCase();
  const suffix = value.slice(offset).match(/^[a-z0-9]*>?/i)?.[0] ?? "";
  return tags.filter(tag=>tag.startsWith(prefix)).map(tag=>{
    const end = offset+suffix.length;
    const existing = value.slice(end).toLowerCase().startsWith(`</${tag}>`);
    return {label:tag,start:offset-opening[0].length,end,text:voidTags.has(tag)?`<${tag}$0>`:`<${tag}>$0${existing?"":`</${tag}>`}`};
  });
}
export function insertQuickCompletion(value: string, item: QuickCompletion) {
  const cursor = item.text.indexOf("$0");
  const text = item.text.replace("$0", "");
  return {value:value.slice(0,item.start)+text+value.slice(item.end),cursor:item.start+(cursor<0?text.length:cursor)};
}
