import { Fragment, type ElementType, type ReactNode } from 'react';
import styles from './chat.module.scss';

type MarkdownMessageProps = {
  children: string;
};

type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'boldItalic' | 'bold' | 'italic' | 'strike' | 'underline' | 'code'; value: string }
  | { type: 'link'; label: string; href: string };

const INLINE_PATTERN = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\n]+\*|~~[^~]+~~|<u>[^<]+<\/u>|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/g;

function parseInlineTokens(value: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of value.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) tokens.push({ type: 'text', value: value.slice(lastIndex, index) });

    const raw = match[0];
    if (raw.startsWith('***')) tokens.push({ type: 'boldItalic', value: raw.slice(3, -3) });
    else if (raw.startsWith('**')) tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    else if (raw.startsWith('*')) tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    else if (raw.startsWith('~~')) tokens.push({ type: 'strike', value: raw.slice(2, -2) });
    else if (raw.startsWith('<u>')) tokens.push({ type: 'underline', value: raw.slice(3, -4) });
    else if (raw.startsWith('`')) tokens.push({ type: 'code', value: raw.slice(1, -1) });
    else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
      if (link && isSafeLink(link[2])) tokens.push({ type: 'link', label: link[1], href: link[2] });
      else tokens.push({ type: 'text', value: raw });
    }

    lastIndex = index + raw.length;
  }

  if (lastIndex < value.length) tokens.push({ type: 'text', value: value.slice(lastIndex) });
  return tokens;
}

function isSafeLink(value: string) {
  return /^(https?:\/\/|mailto:)/i.test(value.trim());
}

function renderInline(value: string, keyPrefix: string): ReactNode[] {
  return parseInlineTokens(value).map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (token.type) {
      case 'boldItalic':
        return <strong key={key}><em>{token.value}</em></strong>;
      case 'bold':
        return <strong key={key}>{token.value}</strong>;
      case 'italic':
        return <em key={key}>{token.value}</em>;
      case 'strike':
        return <s key={key}>{token.value}</s>;
      case 'underline':
        return <u key={key}>{token.value}</u>;
      case 'code':
        return <code key={key} className={styles.markdownInlineCode}>{token.value}</code>;
      case 'link':
        return (
          <a
            key={key}
            href={token.href}
            target="_blank"
            rel="noreferrer"
            className={styles.markdownLink}
            onClick={(event) => event.stopPropagation()}
          >
            {token.label}
          </a>
        );
      case 'text':
      default:
        return <Fragment key={key}>{token.value}</Fragment>;
    }
  });
}

function parseTableRow(line: string) {
  const normalized = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return normalized.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string) {
  const cells = parseTableRow(line);
  return cells.length > 1 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isTableRow(line: string) {
  return line.includes('|') && parseTableRow(line).length > 1;
}

export function MarkdownMessage({ children }: MarkdownMessageProps) {
  const lines = children.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];

  for (let index = 0; index < lines.length;) {
    const line = lines[index];

    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trimStart().startsWith('```')) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(<pre key={`code-${index}`} className={styles.markdownCodeBlock}><code>{codeLines.join('\n')}</code></pre>);
      continue;
    }

    if (isTableRow(line) && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const headers = parseTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && isTableRow(lines[index]) && !isTableSeparator(lines[index])) {
        rows.push(parseTableRow(lines[index]));
        index += 1;
      }
      blocks.push(
        <div key={`table-${index}`} className={styles.tableWrapper}>
          <table className={styles.markdownTable}>
            <thead><tr>{headers.map((header, cellIndex) => <th key={cellIndex}>{renderInline(header, `th-${index}-${cellIndex}`)}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] ?? '', `td-${index}-${rowIndex}-${cellIndex}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (/^\s*---+\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${index}`} className={styles.markdownRule} />);
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const Heading = `h${heading[1].length}` as ElementType;
      blocks.push(<Heading key={`heading-${index}`} className={styles[`markdownHeading${heading[1].length}`]}>{renderInline(heading[2], `heading-${index}`)}</Heading>);
      index += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      blocks.push(<blockquote key={`quote-${index}`} className={styles.markdownQuote}>{renderInline(line.slice(2), `quote-${index}`)}</blockquote>);
      index += 1;
      continue;
    }

    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push(<div key={`bullet-${index}`} className={styles.markdownListRow}><span>•</span><span>{renderInline(bullet[1], `bullet-${index}`)}</span></div>);
      index += 1;
      continue;
    }

    const ordered = /^(\d+\.)\s+(.*)$/.exec(line);
    if (ordered) {
      blocks.push(<div key={`ordered-${index}`} className={styles.markdownListRow}><span>{ordered[1]}</span><span>{renderInline(ordered[2], `ordered-${index}`)}</span></div>);
      index += 1;
      continue;
    }

    blocks.push(<p key={`paragraph-${index}`} className={styles.markdownParagraph}>{renderInline(line, `paragraph-${index}`)}</p>);
    index += 1;
  }

  return <div className={styles.markdownMessage}>{blocks}</div>;
}
