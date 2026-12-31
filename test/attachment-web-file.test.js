'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {storePrivatePdf, removePrivatePdf} =
  require('../lib/attachment-storage');
const {readPrivatePdfForWeb} =
  require('../lib/attachment-web-file');

async function createFixture(t) {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-web-file-test-')
  );

  t.after(async () => {
    await fs.rm(root, {recursive: true, force: true});
  });

  const content = Buffer.from('%PDF-1.4\nTest document\n%%EOF\n');
  const saved = await storePrivatePdf(content, root);

  return {
    root,
    content,
    saved,
    directoryId: path.basename(saved.directory),
    fileId: path.basename(saved.filePath)
  };
}

test('reads a valid privately stored PDF', async t => {
  const f = await createFixture(t);

  const result = await readPrivatePdfForWeb(
    f.root, f.directoryId, f.fileId
  );

  assert.deepEqual(result.pdf, f.content);
  assert.deepEqual(result.saved, f.saved);

  await removePrivatePdf(result.saved);

  await assert.rejects(
    fs.stat(f.saved.filePath),
    {code: 'ENOENT'}
  );
});

test('rejects path traversal identifiers', async t => {
  const f = await createFixture(t);

  await assert.rejects(
    readPrivatePdfForWeb(f.root, '../secret', f.fileId)
  );

  await assert.rejects(
    readPrivatePdfForWeb(f.root, f.directoryId, '../secret.pdf')
  );
});

test('rejects symbolic-link directories', async t => {
  const f = await createFixture(t);
  const linkName = 'sdui-pdf-ABC123';

  await fs.symlink(
    f.saved.directory,
    path.join(f.root, linkName)
  );

  await assert.rejects(
    readPrivatePdfForWeb(f.root, linkName, f.fileId),
    /Unsafe private PDF directory/
  );
});

test('rejects PDFs with multiple hard links', async t => {
  const f = await createFixture(t);

  await fs.link(
    f.saved.filePath,
    path.join(f.saved.directory, 'another-link')
  );

  await assert.rejects(
    readPrivatePdfForWeb(f.root, f.directoryId, f.fileId),
    /Unsafe private PDF file/
  );
});

test('rejects incorrect PDF contents', async t => {
  const f = await createFixture(t);

  await fs.writeFile(
    f.saved.filePath,
    Buffer.from('INVALID PDF CONTENT')
  );

  await assert.rejects(
    readPrivatePdfForWeb(f.root, f.directoryId, f.fileId),
    /Invalid private PDF content/
  );
});

test('rejects unsafe directory permissions', async t => {
  const f = await createFixture(t);

  await fs.chmod(f.saved.directory, 0o755);

  await assert.rejects(
    readPrivatePdfForWeb(f.root, f.directoryId, f.fileId),
    /Unsafe private PDF directory/
  );
});
