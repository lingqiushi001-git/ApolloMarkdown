import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { makeWord } = require('../desktop/exports.cjs');

describe('desktop/exports.cjs makeWord', () => {
  it('generates a valid docx buffer for headings, rich text, blockquotes, and aligned tables', async () => {
    const blocks = [
      { type: 'heading', level: 1, runs: [{ text: 'Title' }] },
      {
        type: 'paragraph',
        runs: [
          { text: 'Normal ' },
          { text: 'bold', bold: true },
          { text: ' ' },
          { text: 'italic', italics: true },
          { text: ' ' },
          { text: 'strike', strike: true },
          { text: ' ' },
          { text: 'code()', code: true },
          { text: ' ' },
          { text: 'link', link: 'https://example.com' },
        ],
      },
      { type: 'paragraph', quote: true, runs: [{ text: 'Quoted text' }] },
      { type: 'paragraph', code: true, runs: [{ text: 'const x = 1;' }] },
      { type: 'paragraph', indent: 1, runs: [{ text: '• Nested list item' }] },
      { type: 'paragraph', runs: [{ text: '☑ Done task' }] },
      {
        type: 'table',
        rows: [
          [
            { runs: [{ text: 'Left', bold: true }], align: 'left' },
            { runs: [{ text: 'Center', bold: true }], align: 'center' },
            { runs: [{ text: 'Right', bold: true }], align: 'right' },
          ],
          [
            { runs: [{ text: 'a' }], align: 'left' },
            { runs: [{ text: 'b' }], align: 'center' },
            { runs: [{ text: 'c' }], align: 'right' },
          ],
        ],
      },
    ];

    const buf = await makeWord(blocks);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(100);
    // DOCX files are ZIP archives starting with PK (0x50, 0x4b)
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });
});
