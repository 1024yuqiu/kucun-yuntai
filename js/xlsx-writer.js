const XlsxWriter = (() => {
  'use strict';

  const encoder = new TextEncoder();
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) {
      value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
    return value;
  });

  // XLSX accepts uncompressed ZIP entries. Each CRC covers the UTF-8 bytes on disk.
  function zip(files) {
    const parts = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const [path, xml] of Object.entries(files)) {
      const name = encoder.encode(path);
      const data = encoder.encode('<?xml version="1.0" encoding="UTF-8"?>' + xml);
      let crc = 0xffffffff;
      for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
      crc ^= 0xffffffff;

      const local = new DataView(new ArrayBuffer(30 + name.length));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 0x21, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      new Uint8Array(local.buffer).set(name, 30);
      parts.push(local.buffer, data);

      const central = new DataView(new ArrayBuffer(46 + name.length));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(14, 0x21, true);
      central.setUint32(16, crc, true);
      central.setUint32(20, data.length, true);
      central.setUint32(24, data.length, true);
      central.setUint16(28, name.length, true);
      central.setUint32(42, offset, true);
      new Uint8Array(central.buffer).set(name, 46);
      directory.push(central.buffer);
      offset += local.byteLength + data.length;
      directorySize += central.byteLength;
    }

    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, directory.length, true);
    end.setUint16(10, directory.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...directory, end.buffer], { type: mime });
  }

  function create(rows) {
    const sheetRows = rows.map((row, rowIndex) => {
      const number = rowIndex + 1;
      const cells = row.map((value, column) => {
        const ref = String.fromCharCode(65 + column) + number;
        if (typeof value === 'number') return `<c r="${ref}" t="n"><v>${value}</v></c>`;
        // Inline strings preserve text as text, including leading zeros and formula-like names.
        const escaped = String(value ?? '').replace(/[&<>\r]/g, (ch) => (
          { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\r': '&#13;' }[ch]
        ));
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
      });
      return `<row r="${number}">${cells.join('')}</row>`;
    });
    const columns = [24, 16, 20, 14, 14, 18, 16].slice(0, rows[0].length)
      .map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`);
    return zip({
      '[Content_Types].xml': `<Types xmlns="${pkg}/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="${mime}.main+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      </Types>`,
      '_rels/.rels': `<Relationships xmlns="${pkg}/relationships">
        <Relationship Id="rId1" Type="${office}/relationships/officeDocument" Target="xl/workbook.xml"/>
      </Relationships>`,
      'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${office}/relationships">
        <sheets><sheet name="库存台账" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pkg}/relationships">
        <Relationship Id="rId1" Type="${office}/relationships/worksheet" Target="worksheets/sheet1.xml"/>
      </Relationships>`,
      'xl/worksheets/sheet1.xml': `<worksheet xmlns="${main}"><cols>${columns.join('')}</cols>
        <sheetData>${sheetRows.join('')}</sheetData>
      </worksheet>`,
    });
  }

  return { create };
})();
