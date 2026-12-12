// Round-trip tests for js/xlsx-writer.js and js/xlsx-reader.js.
//
// Both scripts are plain browser IIFEs (top-level `const XlsxWriter = ...`),
// not modules, so they are loaded here by evaluating their unmodified source
// in a vm context that carries the browser globals they rely on. Node v24
// already provides Blob / Response / DecompressionStream / TextEncoder /
// TextDecoder; only DOMParser is missing, so @xmldom/xmldom fills that gap.
//
// Reader semantics the assertions below are aligned with (from source):
// - XlsxReader.read() resolves to { sheets: [{ name, rows: [{ rowNumber, cells }] }] },
//   so the comparable 2D array is sheets[0].rows.map((r) => r.cells).
// - Cells written as numbers (t="n") come back through Number(raw): real numbers.
// - Cells written as inlineStr come back as the exact string, untouched.
// - A cell position the writer skipped would read back as null; the writer
//   never skips, so round-tripped rows compare equal cell for cell.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';

function loadScripts() {
  const context = vm.createContext({
    Blob,
    Response,
    DecompressionStream,
    TextEncoder,
    TextDecoder,
    DOMParser,
  });
  for (const name of ['xlsx-writer', 'xlsx-reader']) {
    const source = readFileSync(new URL(`../js/${name}.js`, import.meta.url), 'utf8');
    vm.runInContext(source, context, { filename: `${name}.js` });
  }
  return {
    XlsxWriter: vm.runInContext('XlsxWriter', context),
    XlsxReader: vm.runInContext('XlsxReader', context),
  };
}

const { XlsxWriter, XlsxReader } = loadScripts();

// Writer output -> reader input -> plain 2D array of cell values.
async function roundTrip(rows) {
  const blob = XlsxWriter.create(rows);
  const { sheets } = await XlsxReader.read(blob);
  assert.equal(sheets.length, 1);
  // The reader ran inside the vm context, so its arrays carry that realm's
  // Array prototype and deepStrictEqual would reject them as "not
  // reference-equal" despite identical contents. Array.from — called here,
  // in this realm — re-creates both array levels; cell values are primitives.
  return Array.from(sheets[0].rows, (row) => Array.from(row.cells));
}

test('round-trip: Chinese text, strings, integers, decimals, 0 and empty strings survive', async () => {
  const rows = [
    ['品名', '规格', '数量', '单价', '备注'],
    ['A4复印纸', '500张/包', 50, 12.5, '常用'],
    ['签字笔', '0.5mm', 0, 1.2, ''],
    ['笔记本', 'A5', 200, 0, '赠品'],
  ];
  const back = await roundTrip(rows);
  // Numbers return as numbers (reader does Number(raw) for t="n" cells) and
  // strings — including '' — return byte-for-byte, so a strict deep equal
  // against the input is the correct assertion, not a stringified comparison.
  assert.deepEqual(back, rows);
});

test('round-trip: sheet name written by the writer is read back', async () => {
  const { sheets } = await XlsxReader.read(XlsxWriter.create([['x']]));
  assert.equal(sheets[0].name, '库存台账');
});

test('round-trip: leading-zero strings stay text and are not eaten as numbers', async () => {
  // The writer deliberately stores strings as inlineStr so codes like
  // "00123" keep their leading zeros; the reader must hand back the string.
  const rows = [
    ['编号', '名称'],
    ['00123', '测试物料'],
    ['00007', '另一物料'],
  ];
  const back = await roundTrip(rows);
  assert.deepEqual(back, rows);
  assert.equal(typeof back[1][0], 'string');
  assert.equal(back[1][0], '00123');
});

test('round-trip: formula-like strings stay literal text', async () => {
  // "=SUM(A1:A2)" is written as inlineStr, never as a formula cell, so the
  // reader returns the original characters instead of a computed value.
  const rows = [
    ['公式', '值'],
    ['=SUM(A1:A2)', 3],
  ];
  const back = await roundTrip(rows);
  assert.deepEqual(back, rows);
  assert.equal(back[1][0], '=SUM(A1:A2)');
});

test('bad input: non-ZIP bytes are rejected with XlsxError', async () => {
  const junk = new Blob([
    new TextEncoder().encode('this is plainly not a zip archive, just text bytes'),
  ]);
  // openZip() cannot find the end-of-central-directory signature and throws
  // XlsxError, which surfaces as a rejection of the async read().
  await assert.rejects(() => XlsxReader.read(junk), XlsxReader.XlsxError);
});
