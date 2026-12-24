import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePolicy } from './parsePolicy';

const source = readFileSync(new URL('./content/privacy-policy.vi.md', import.meta.url), 'utf8');

describe('privacy policy document', () => {
  const blocks = parsePolicy(source);

  it('has one title and 15 numbered sections after the summary', () => {
    expect(blocks.filter((b) => b.type === 'title')).toHaveLength(1);
    const headings = blocks.flatMap((b) => (b.type === 'heading' ? [b.text] : []));
    expect(headings).toHaveLength(16);
    headings.slice(1).forEach((text, i) => expect(text.startsWith(`${i + 1}. `)).toBe(true));
  });

  it('keeps every table row the same width as its header', () => {
    for (const block of blocks) {
      if (block.type !== 'table') continue;
      block.rows.forEach((row) => expect(row).toHaveLength(block.head.length));
    }
  });

  it('ships no internal review markers', () => {
    expect(source).not.toMatch(/\[B\d|DỰ THẢO|C2_PRIVACY/);
  });
});
