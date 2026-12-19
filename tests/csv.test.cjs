const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { readDataset, explainError } = require('./load.cjs')('src/services/csvService.ts');

async function fixture(t, data) {
  const dir = await fs.mkdtemp(join(tmpdir(), 'open-wrangler-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.csv');
  await fs.writeFile(file, data);
  return file;
}
const read = path => readDataset(path, new AbortController().signal);
const fails = (file, match) => assert.rejects(read(file), error => {
  assert.match(explainError(error), match);
  assert.doesNotMatch(explainError(error), /private-data/);
  return true;
});

test('sample counts records, preserves the source and limits the preview', async () => {
  const file = 'examples/sample.csv';
  const original = await fs.readFile(file);
  const d = await read(file);
  assert.equal(d.rowCount, 105);
  assert.equal(d.rows.length, 100);
  assert.equal(d.rows[99][0], '100');
  assert.equal(d.columns.length, 5);
  assert.deepEqual(await fs.readFile(file), original);
});

test('BOM, CRLF, blank lines, duplicates, quotes, empty cells and multiline fields', async t => {
  const file = await fixture(t, '\uFEFFid,a,a,\r\n\r\n001,"Москва, Россия","a""b",\r\n,🌱,,"x\r\ny"');
  assert.deepEqual(await read(file), {
    columns: ['id','a','a',''], rowCount: 2,
    rows: [['001','Москва, Россия','a"b',''],['','🌱','','x\r\ny']]
  });
});

test('a UTF-8 character and a quoted value cross chunks', async t => {
  const field = 'a'.repeat(16380) + '🍎,b';
  const file = await fixture(t, 'a\n"' + field + '"');
  assert.deepEqual((await read(file)).rows, [[field]]);
});

test('header alone is valid', async t => {
  assert.deepEqual(await read(await fixture(t, 'x')), { columns: ['x'], rows: [], rowCount: 0 });
});

for (const [name, data, match] of [
  ['empty file', '', /empty/],
  ['unclosed quote', 'a\n"private-data', /Invalid CSV/],
  ['wrong width after preview', 'a,b\n'+'x,y\n'.repeat(100)+'private-data', /Invalid CSV/],
  ['incomplete UTF-8', Buffer.from([97,10,240]), /UTF-8/],
  ['wide row of empty cells', ','.repeat(256), /256 column/],
  ['long field', 'x\n'+'a'.repeat(270000), /256 KiB/],
  ['large preview', 'x\n'+('a'.repeat(12000)+'\n').repeat(100), /1 MiB/]
]) test(name, async t => fails(await fixture(t, data), match));

test('oversized file, directory and missing file', async t => {
  const file = await fixture(t, '');
  await fs.truncate(file, 25 * 1024 * 1024 + 1);
  await fails(file, /25 MiB/);
  await fails(join(file, '..'), /regular CSV/);
  await fs.unlink(file);
  await fails(file, /read access/);
});

test('cancellation interrupts an active read', async t => {
  const file = await fixture(t, 'a,b\n'.repeat(100000));
  const controller = new AbortController();
  const reading = readDataset(file, controller.signal);
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(reading, { name: 'AbortError' });
});
