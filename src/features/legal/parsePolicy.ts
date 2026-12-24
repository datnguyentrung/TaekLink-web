/** Parser for the small markdown subset used by the policy document. */
export type Inline = { text: string; bold?: boolean; href?: string };
export type Block =
  | { type: 'title'; text: string }
  | { type: 'heading'; id: string; text: string }
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'list'; items: Inline[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] };

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

export function parseInline(source: string): Inline[] {
  const parts: Inline[] = [];
  let last = 0;
  for (const match of source.matchAll(INLINE)) {
    if (match.index > last) parts.push({ text: source.slice(last, match.index) });
    const [whole, bold, label, url, email] = match;
    if (bold) parts.push({ text: bold, bold: true });
    else if (email) parts.push({ text: email, href: `mailto:${email}` });
    else parts.push({ text: label, href: url });
    last = match.index + whole.length;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}

const cells = (line: string) =>
  line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => parseInline(cell.trim()));

export function parsePolicy(markdown: string): Block[] {
  const blocks: Block[] = [];
  let section = 0;
  for (const chunk of markdown.replace(/\r/g, '').split(/\n{2,}/)) {
    let lines = chunk.split('\n').filter((line) => line.trim());
    while (lines.length) {
      const [first] = lines;
      let used = 1;
      if (first.startsWith('# ')) blocks.push({ type: 'title', text: first.slice(2) });
      else if (first.startsWith('## ')) {
        blocks.push({ type: 'heading', id: `muc-${++section}`, text: first.slice(3) });
      } else if (first.startsWith('- ')) {
        while (lines[used]?.startsWith('- ')) used++;
        blocks.push({ type: 'list', items: lines.slice(0, used).map((l) => parseInline(l.slice(2))) });
      } else if (first.startsWith('|')) {
        while (lines[used]?.startsWith('|')) used++;
        const [head, , ...rows] = lines.slice(0, used);
        blocks.push({ type: 'table', head: cells(head), rows: rows.map(cells) });
      } else {
        while (lines[used] && !/^(#|- |\|)/.test(lines[used])) used++;
        blocks.push({ type: 'paragraph', content: parseInline(lines.slice(0, used).join(' ')) });
      }
      lines = lines.slice(used);
    }
  }
  return blocks;
}
