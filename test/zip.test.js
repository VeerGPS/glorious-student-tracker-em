'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { startServer, adminToken } = require('./helpers');
const { createZip, crc32 } = require('../src/zip');

// Reads a stored (uncompressed) ZIP back: [{ name, data }]
function readZip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(dataStart, dataStart + size);
    assert.equal(crc32(data), buf.readUInt32LE(p + 16), `checksum of ${name}`);
    out.push({ name, data });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

test('zip writer round-trips files with a valid checksum', () => {
  const zip = createZip([{ name: 'a.txt', data: Buffer.from('hello') }, { name: 'b.pdf', data: Buffer.alloc(1000, 7) }]);
  const files = readZip(zip);
  assert.deepEqual(files.map(f => f.name), ['a.txt', 'b.pdf']);
  assert.equal(files[0].data.toString(), 'hello');
  assert.equal(typeof zlib.crc32 === 'function' ? zlib.crc32(files[1].data) >>> 0 : crc32(files[1].data), crc32(Buffer.alloc(1000, 7)));
});

test('one Excel upload, then a separate PDF per student in one ZIP', async t => {
  const srv = await startServer();
  t.after(() => srv.close());
  const office = await adminToken(srv);
  const saved = await srv.call('POST', '/api/tests/import', {
    std: '10',
    name: 'Unit Test 1',
    date: '2026-08-14',
    papers: [{ subject: 'Science', max: 30 }, { subject: 'English', max: 30 }],
    rows: [
      { line: 2, roll: 1, name: 'AARY TABIYAD', values: [23, 27] },
      { line: 3, roll: 2, name: 'ABHIRA SISODIYA', values: [14, 9] },
      { line: 4, roll: 3, name: 'BHAVYA PATEL', values: [20, 21] }
    ],
    dryRun: false
  }, office);
  assert.equal(saved.status, 200);
  assert.equal(saved.data.studentIds.length, 3, 'the upload says which students were in the file');

  // Two different children with exactly the same name must not overwrite each other inside the ZIP.
  const twinA = await srv.call('POST', '/api/students', { std: '10', roll: 4, name: 'SAME NAME' }, office);
  const twinB = await srv.call('POST', '/api/students', { std: '10', roll: 5, name: 'SAME NAME' }, office);
  const ids = [...saved.data.studentIds, twinA.data.student.id, twinB.data.student.id];

  const zip = await srv.call('GET', `/api/report-cards.zip?students=${ids.join(',')}&tests=${saved.data.test.id}&template=modern`, undefined, office);
  assert.equal(zip.status, 200);
  assert.equal(zip.headers.get('content-type'), 'application/zip');
  const files = readZip(zip.data);
  assert.equal(files.length, 5);
  files.forEach(f => assert.equal(f.data.subarray(0, 5).toString(), '%PDF-', `${f.name} is a PDF`));
  assert.equal(new Set(files.map(f => f.name)).size, 5, 'two students with the same name get different file names');

  const wholeClass = await srv.call('GET', '/api/report-cards.zip?std=10&tests=all', undefined, office);
  assert.equal(wholeClass.status, 200);
  assert.equal(readZip(wholeClass.data).length, 5);

  assert.equal((await srv.call('GET', '/api/report-cards.zip?std=5', undefined, office)).status, 404, 'a class with no students says so');
  assert.equal((await srv.call('GET', '/api/report-cards.zip?std=10')).status, 401, 'sign-in is required');
});
