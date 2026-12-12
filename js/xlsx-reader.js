/*
 * 零依赖 .xlsx 读取器
 * .xlsx 本质是 ZIP 压缩包 + XML：这里用浏览器自带的 DecompressionStream 解压，
 * DOMParser 解析 XML，把每个工作表读成二维数组。只读取单元格的值，不处理样式和公式。
 */
const XlsxReader = (() => {
  const utf8 = new TextDecoder('utf-8');

  class XlsxError extends Error {}

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new XlsxError('当前浏览器不支持读取 Excel，请使用新版 Chrome / Edge / Firefox / Safari。');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function openZip(buffer) {
    const view = new DataView(buffer);
    const u16 = (o) => view.getUint16(o, true);
    const u32 = (o) => view.getUint32(o, true);

    // 从文件尾部回找「中央目录结束」标记
    let eocd = -1;
    const floor = Math.max(0, buffer.byteLength - 65557);
    for (let i = buffer.byteLength - 22; i >= floor; i--) {
      if (u32(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) {
      throw new XlsxError('这不是有效的 .xlsx 文件。如果是旧版 .xls 或 CSV，请先在 Excel 中「另存为 .xlsx」再导入。');
    }

    const entries = new Map();
    let p = u32(eocd + 16);
    const total = u16(eocd + 10);
    for (let k = 0; k < total; k++) {
      if (u32(p) !== 0x02014b50) throw new XlsxError('Excel 文件结构已损坏，无法读取。');
      const nameLen = u16(p + 28);
      const name = utf8.decode(new Uint8Array(buffer, p + 46, nameLen));
      entries.set(name, { method: u16(p + 10), size: u32(p + 20), offset: u32(p + 42) });
      p += 46 + nameLen + u16(p + 30) + u16(p + 32);
    }

    return {
      async read(name) {
        const e = entries.get(name);
        if (!e) return null;
        const start = e.offset + 30 + u16(e.offset + 26) + u16(e.offset + 28);
        const raw = new Uint8Array(buffer, start, e.size);
        if (e.method === 0) return utf8.decode(raw);
        if (e.method === 8) return utf8.decode(await inflateRaw(raw));
        throw new XlsxError('Excel 文件使用了不支持的压缩方式，请在 Excel 中重新保存后再试。');
      },
    };
  }

  const parseXml = (text) => new DOMParser().parseFromString(text, 'application/xml');
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));

  function colIndex(ref) {
    const letters = /^[A-Z]+/i.exec(ref || '');
    if (!letters) return -1;
    let n = 0;
    for (const ch of letters[0].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  // 富文本里的注音（rPh）不算正文
  const richText = (node) => all(node, 't')
    .filter((t) => t.parentNode.localName !== 'rPh')
    .map((t) => t.textContent).join('');

  function resolveTarget(target) {
    if (target.startsWith('/')) return target.slice(1);
    return 'xl/' + target.replace(/^\.\//, '');
  }

  async function read(file) {
    const zip = openZip(await file.arrayBuffer());

    const workbookXml = await zip.read('xl/workbook.xml');
    if (!workbookXml) throw new XlsxError('文件里没有找到 Excel 工作簿内容，请确认是 Excel 保存的 .xlsx 文件。');

    const rels = new Map();
    const relsXml = await zip.read('xl/_rels/workbook.xml.rels');
    if (relsXml) {
      for (const r of all(parseXml(relsXml), 'Relationship')) rels.set(r.getAttribute('Id'), r.getAttribute('Target'));
    }

    const shared = [];
    const sstXml = await zip.read('xl/sharedStrings.xml');
    if (sstXml) for (const si of all(parseXml(sstXml), 'si')) shared.push(richText(si));

    const sheets = [];
    const sheetNodes = all(parseXml(workbookXml), 'sheet');
    for (let i = 0; i < sheetNodes.length; i++) {
      const node = sheetNodes[i];
      const rid = node.getAttribute('r:id') ||
        node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const path = rels.has(rid) ? resolveTarget(rels.get(rid)) : `xl/worksheets/sheet${i + 1}.xml`;
      const xml = await zip.read(path);
      if (!xml) continue;

      const rows = [];
      for (const rowNode of all(parseXml(xml), 'row')) {
        const rowNumber = Number(rowNode.getAttribute('r')) || rows.length + 1;
        const cells = [];
        let next = 0;
        for (const c of all(rowNode, 'c')) {
          const idx = c.hasAttribute('r') ? colIndex(c.getAttribute('r')) : next;
          next = idx + 1;
          const type = c.getAttribute('t');
          const v = all(c, 'v')[0];
          const raw = v ? v.textContent : '';
          let value = null;
          if (type === 's') value = shared[Number(raw)] ?? '';
          else if (type === 'inlineStr') value = richText(c);
          else if (type === 'str') value = raw;
          else if (type === 'b') value = raw === '1';
          else if (type === 'e') value = { error: raw };
          else if (raw !== '') value = Number(raw);
          cells[idx] = value;
        }
        rows.push({ rowNumber, cells: Array.from(cells, (x) => (x === undefined ? null : x)) });
      }
      sheets.push({ name: node.getAttribute('name') || `Sheet${i + 1}`, rows });
    }
    if (!sheets.length) throw new XlsxError('文件里没有可读取的工作表。');
    return { sheets };
  }

  return { read, XlsxError };
})();
