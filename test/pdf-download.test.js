'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requirePdfDownloadsEnabled, parseCommand, getReferences, downloadPdf } = require('../lib/pdf-download');
const { savePdfScratch, PdfScratch, ensurePrivatePdfObjects, PDF_RETENTION_MS, CLEANUP_RETRY_MS } = require('../lib/pdf-storage');
const pdf = Buffer.from('%PDF-1.7\nminimal test fixture\n%%EOF');
const ref = 'https://api.sdui.app/v1/files/1';
const mock = (body = pdf, headers = { 'content-type': 'application/pdf' }) =>
  new Response(body, { status: 200, headers });
const entry = { id: 1, attachments: [
  { id: 2, name: 'notice.pdf', meta: { download_uri: ref, temp_uri: 'https://sdui.app/file?private=test' } },
  { id: 3, name: 'image.png', meta: { download_uri: ref } }
] };

test('PDF downloads require explicit per-instance opt-in', () => {
  for (const config of [undefined, {}, {downloadNewsPdfs:false}, {downloadNewsPdfs:'true'}]) {
    assert.throws(() => requirePdfDownloadsEnabled(config), {code:'download_disabled'});
  }
  assert.doesNotThrow(() => requirePdfDownloadsEnabled({downloadNewsPdfs:true}));
});

test('only numeric IDs and bounded input are accepted', () => {
  assert.deepEqual(parseCommand('{"newsId":"1","attachmentId":"2"}'), {newsId:'1', attachmentId:'2'});
  for (const value of ['{}', 'null', 'bad', '{"newsId":"1","attachmentId":"../file"}', 'x'.repeat(201)]) {
    assert.throws(() => parseCommand(value), {code:'invalid_command'});
  }
});

test('references come from a PDF in the current authenticated news feed only', () => {
  assert.deepEqual(getReferences([entry], {newsId:'1', attachmentId:'2'}), [ref, 'https://sdui.app/file?private=test']);
  assert.throws(() => getReferences([entry], {newsId:'2', attachmentId:'2'}), {code:'pdf_not_found'});
  assert.throws(() => getReferences([entry], {newsId:'1', attachmentId:'3'}), {code:'pdf_not_found'});
});

test('valid PDF and bearer on the API only', async () => {
  const calls = [];
  const result = await downloadPdf(ref, 'test', { fetchImpl: async (url, opts) => {
    calls.push([url, opts.headers]);
    if (calls.length === 1) return new Response(null, {status:302, headers:{location:'https://sdui.app/file'}});
    return mock();
  }});
  assert.deepEqual(result, pdf);
  assert.equal(calls[0][1].Authorization, 'Bearer test');
  assert.equal(calls[1][1].Authorization, undefined);
});

test('unverified and non-HTTPS locations are never requested', async () => {
  for (const url of ['http://api.sdui.app/v1/file','https://api.sdui.app.evil.test/v1/file',
    'https://evil.test/file','http://127.0.0.1/file','https://user:pass@api.sdui.app/v1/file',
    'https://api.sdui.app:443/other']) {
    await assert.rejects(downloadPdf(url, 'test', {fetchImpl: () => assert.fail('unexpected fetch')}),
      {code:'unverified_download_origin'});
  }
});

test('untrusted redirect is blocked before issuing a second request', async () => {
  let calls = 0;
  await assert.rejects(downloadPdf(ref, 'test', {fetchImpl: async () => {
    calls++;
    return new Response(null, {status:302, headers:{location:'https://evil.test/file?secret=test'}});
  }}), {code:'unverified_download_origin'});
  assert.equal(calls,1);
});

test('rejects non-PDF content and fake PDF content', async () => {
  await assert.rejects(downloadPdf(ref, 'test', {fetchImpl: async()=>mock('html', {'content-type':'text/html'})}), {code:'not_pdf'});
  await assert.rejects(downloadPdf(ref, 'test', {fetchImpl: async()=>mock('html')}), {code:'not_pdf'});
});

test('enforces declared and streamed size limits', async () => {
  await assert.rejects(downloadPdf(ref, 'test', {maxBytes:10, fetchImpl: async()=>mock(pdf, {
    'content-type':'application/pdf', 'content-length':'100'
  })}), {code:'too_large'});
  await assert.rejects(downloadPdf(ref, 'test', {maxBytes:10, fetchImpl: async()=>mock()}), {code:'too_large'});
});

test('sanitizes network failures and honors timeout', async () => {
  await assert.rejects(downloadPdf(ref, 'test', {fetchImpl: async()=>{ throw Error('private URL with secret'); }}), {code:'download_failed'});
  await assert.rejects(downloadPdf(ref, 'test', {timeoutMs:5, fetchImpl: async(_url, opts)=>new Promise((_, reject)=>{
    opts.signal.addEventListener('abort', ()=>reject(Error('aborted')), {once:true});
  })}), {code:'timeout'});
});

const privateFileAcl = {
  owner:'system.user.admin', ownerGroup:'system.group.administrator', permissions:0x600
};

function storageMock() {
  const calls = [];
  let file = null;
  let status = '{}';
  let failDelete = false;
  const objects = new Map([
    ['attachments',{type:'meta', acl:{owner:'system.user.other',ownerGroup:'system.group.users',object:0x666}}],
    ['news.downloadPdf',{type:'state',acl:{owner:'system.user.other',ownerGroup:'system.group.users',object:0x666,state:0x666}}],
    ['news.downloadStatus',{type:'state',acl:{owner:'system.user.other',ownerGroup:'system.group.users',object:0x666,state:0x666}}]
  ]);
  const adapter = {
    namespace:'sdui.1',
    log:{warn:()=>{}},
    extendObjectAsync:async (id, def) => {
      const current = objects.get(id) || {};
      objects.set(id,{...current,...def,acl:{...current.acl,...def.acl}});
    },
    getObjectAsync:async id => objects.get(id),
    fileExistsAsync:async (...args) => {calls.push(['exists',...args]); return file !== null;},
    unlinkAsync:async (...args) => {
      calls.push(['unlink',...args]);
      if (failDelete) throw Error('cannot delete');
      file=null;
    },
    writeFileAsync:async (...args) => {
      calls.push(['write',...args]);
      file={file:'current.pdf', isDir:false, acl:{...privateFileAcl}};
    },
    readDirAsync:async (...args) => {
      calls.push(['list',...args]);
      return file ? [file] : [];
    },
    getStateAsync:async () => ({val:status}),
    setStateAsync:async (_id, state) => {status=state.val;}
  };
  return {
    adapter,calls,objects,
    setFile(val){file=val;},getFile(){return file;},
    setStatus(val){status=JSON.stringify(val);},getStatus(){return JSON.parse(status);},
    failDelete(val){failDelete=val;}
  };
}

function fakeClock() {
  let now=Date.parse('2026-01-01T00:00:00Z');
  const timers=[];
  return {
    now:()=>now, timers,
    setTimer(fn,delay){const timer={fn,delay,cancelled:false}; timers.push(timer); return timer;},
    clearTimer(timer){timer.cancelled=true;},
    advance(ms){now+=ms;},
    async fire(timer){await timer.fn();}
  };
}

test('scratch storage replaces the previous file and checks the private per-instance file ACL', async () => {
  const mock=storageMock();
  mock.setFile({file:'current.pdf',isDir:false,acl:{permissions:0x644}});
  assert.equal(await savePdfScratch(mock.adapter,pdf),'sdui.1.attachments/current.pdf');
  assert.deepEqual(mock.calls,[
    ['exists','sdui.1.attachments','current.pdf'],
    ['unlink','sdui.1.attachments','current.pdf'],
    ['write','sdui.1.attachments','current.pdf',pdf,{
      mode:0x600,user:'system.user.admin',group:'system.group.administrator',mimeType:'application/pdf'
    }],
    ['list','sdui.1.attachments','']
  ]);
  mock.failDelete(true);
  mock.adapter.writeFileAsync=async()=>assert.fail('must not proceed after failed cleanup');
  await assert.rejects(savePdfScratch(mock.adapter,pdf),/cannot delete/);
});

test('wrong persisted file ACL is rejected and the file removed before returning a path', async () => {
  const mock=storageMock();
  mock.adapter.writeFileAsync=async()=>mock.setFile({file:'current.pdf',isDir:false,acl:{...privateFileAcl,permissions:0x644}});
  await assert.rejects(savePdfScratch(mock.adapter,pdf),{code:'private_acl_failed'});
  assert.equal(mock.getFile(),null);
});

test('existing permissive object ACLs are migrated and read back; stale PDF is removed at startup', async () => {
  const mock=storageMock();
  const clock=fakeClock();
  mock.setFile({file:'current.pdf',isDir:false,acl:{permissions:0x644}});
  const scratch=new PdfScratch(mock.adapter,clock);
  await scratch.initialize();
  for (const [id,obj] of mock.objects) {
    assert.equal(obj.acl.owner,'system.user.admin');
    assert.equal(obj.acl.ownerGroup,'system.group.administrator');
    assert.equal(obj.acl.object,0x600);
    if(id.startsWith('news.')) assert.equal(obj.acl.state,0x600);
  }
  assert.equal(mock.getFile(),null);
  mock.adapter.extendObjectAsync=async()=>{};
  mock.objects.get('news.downloadPdf').acl.state=0x666;
  await assert.rejects(ensurePrivatePdfObjects(mock.adapter),{code:'private_acl_failed'});
});

test('15-minute automatic cleanup removes file and expires matching status', async () => {
  const mock=storageMock(), clock=fakeClock();
  const scratch=new PdfScratch(mock.adapter,clock);
  const command={newsId:'1',attachmentId:'2'};
  await scratch.initialize();
  const result=await scratch.save(pdf,command);
  mock.setStatus({...command,status:'ready',...result});
  assert.equal(PDF_RETENTION_MS,900000);
  assert.equal(clock.timers[0].delay,PDF_RETENTION_MS);
  assert.equal(Date.parse(result.expiresAt),clock.now()+PDF_RETENTION_MS);
  assert.notEqual(mock.getFile(),null);
  clock.advance(PDF_RETENTION_MS);
  await clock.fire(clock.timers[0]);
  assert.equal(mock.getFile(),null);
  assert.deepEqual(mock.getStatus(),{...command,status:'expired',expiresAt:result.expiresAt});
});

test('a late expiry from a previous download cannot remove the replacement file', async () => {
  const mock=storageMock(),clock=fakeClock();
  const scratch=new PdfScratch(mock.adapter,clock);
  await scratch.initialize();
  const one={newsId:'1',attachmentId:'2'},two={newsId:'1',attachmentId:'3'};
  await scratch.save(pdf,one);
  const old=clock.timers[0];
  clock.advance(1000);
  const result=await scratch.save(pdf,two);
  mock.setStatus({...two,status:'ready',...result});
  assert.equal(old.cancelled,true);
  await clock.fire(old); // Simulate callback already queued despite cancellation.
  assert.notEqual(mock.getFile(),null);
  assert.equal(mock.getStatus().attachmentId,'3');
  await clock.fire(clock.timers[1]);
  assert.equal(mock.getFile(),null);
  assert.equal(mock.getStatus().status,'expired');
});

test('already deleted file is harmless; cleanup retries after transient failure, and shutdown removes scratch', async () => {
  const mock=storageMock(),clock=fakeClock();
  const scratch=new PdfScratch(mock.adapter,clock);
  await scratch.initialize();
  const command={newsId:'1',attachmentId:'2'};
  let result=await scratch.save(pdf,command);
  mock.setStatus({...command,status:'ready',...result});
  mock.failDelete(true);
  await clock.fire(clock.timers[0]);
  assert.notEqual(mock.getFile(),null);
  assert.equal(clock.timers[1].delay,CLEANUP_RETRY_MS);
  mock.failDelete(false);
  await clock.fire(clock.timers[1]);
  assert.equal(mock.getFile(),null);
  assert.equal(mock.getStatus().status,'expired');
  result=await scratch.save(pdf,command);
  mock.setStatus({...command,status:'ready',...result});
  mock.setFile(null); // Consumer already cleaned up.
  await clock.fire(clock.timers[2]);
  assert.equal(mock.getStatus().status,'expired');
  await scratch.save(pdf,command);
  await scratch.stop();
  assert.equal(mock.getFile(),null);
  assert.equal(clock.timers[3].cancelled,true);
  await assert.rejects(scratch.save(pdf,command),{code:'download_stopped'});
});

test('blocked origin diagnostic excludes path, query, credentials and fragment', async () => {
  const neverFetch = () => assert.fail('unverified destinations must not be fetched');
  await assert.rejects(downloadPdf('https://files.example.test/private?token=SECRET#fragment', 'secret', {fetchImpl:neverFetch}), e => {
    assert.equal(e.code,'unverified_download_origin');
    assert.deepEqual(e.diagnostic,{stage:'reference',reason:'origin_not_allowlisted',origin:'https://files.example.test'});
    assert.equal(JSON.stringify(e).includes('SECRET'),false);
    return true;
  });
  await assert.rejects(downloadPdf('https://user:password@files.example.test/private', 'secret', {fetchImpl:neverFetch}), e => {
    assert.deepEqual(e.diagnostic,{stage:'reference',reason:'embedded_credentials'});
    return true;
  });
  await assert.rejects(downloadPdf('https://api.sdui.app/private?secret=x', 'secret', {fetchImpl:neverFetch}), e => {
    assert.deepEqual(e.diagnostic,{stage:'reference',reason:'api_path_not_allowlisted',origin:'https://api.sdui.app'});
    return true;
  });
  await assert.rejects(downloadPdf(ref,'secret',{fetchImpl:async()=>new Response(null,{status:302,headers:{location:'https://cdn.example.test/path?secret=x'}})}), e => {
    assert.deepEqual(e.diagnostic,{stage:'redirect',reason:'origin_not_allowlisted',origin:'https://cdn.example.test'});
    return true;
  });
});

test('verified OVH storage URL works without bearer or arbitrary OVH host access', async () => {
  const origin = 'https://s3.de.io.cloud.ovh.net';
  const address = origin + '/bucket/file.pdf?signature=synthetic';
  const result = await downloadPdf(address,'private-token',{fetchImpl:async(url, opts)=>{
    assert.equal(url,address);
    assert.equal(opts.headers.Authorization,undefined);
    assert.equal(opts.redirect,'manual');
    return mock(pdf,{'content-type':'binary/octet-stream'});
  }});
  assert.deepEqual(result,pdf);
  await assert.rejects(downloadPdf('https://other.de.io.cloud.ovh.net/file','secret',{
    fetchImpl:()=>assert.fail('unverified origin')
  }), {code:'unverified_download_origin'});
  let calls=0;
  await assert.rejects(downloadPdf(address,'secret',{fetchImpl:async()=>{
    calls++;
    return new Response(null,{status:302,headers:{location:ref}});
  }}), {code:'unverified_download_origin'});
  assert.equal(calls,1);
});
