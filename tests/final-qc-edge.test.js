'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');
const {generateKeyPairSync, sign, createHash, webcrypto, randomUUID} = require('node:crypto');

function handler(name, db) {
 let serve;
 const file = join(__dirname, '../cloud/supabase/functions', name, 'index.ts');
 const source = stripTypeScriptTypes(readFileSync(file, 'utf8').replace(/^import .*;$/m, ''));
 runInNewContext(source, {
  Deno: {serve: callback => {serve = callback;}, env: {get: () => 'fixture'}},
  createClient: () => db, Request, Response, TextEncoder, atob, crypto: webcrypto
 });
 return (body, token) => serve(new Request('https://fixture.local', {
  method: 'POST', headers: token ? {Authorization: 'Bearer ' + token} : {},
  body: JSON.stringify(body)
 }));
}

test('cloud Final QC requires an authenticated staff session before calling the RPC', async () => {
 const request = {action: 'complete', protocol: 1, id: 'QC-42', serial: 'TEST'};
 let calls = 0;
 const app = handler('apex-final-qc', {
  auth: {getUser: async token => ({data: {user: token === 'staff' ? {id: 'fixture'} : null}})},
  rpc: async (method, args) => {
   assert.equal(method, 'apex_final_qc');
   assert.equal(JSON.stringify(args.p_request), JSON.stringify(request));
   calls++;
   return {data: {ok: true}};
  }
 });
 assert.equal((await app(request)).status, 401);
 assert.equal((await app(request, 'bad')).status, 401);
 assert.equal((await app(request, 'staff')).status, 200);
 assert.equal(calls, 1);
});

test('portable Final QC validates signed evidence and consumes the challenge once', async () => {
 const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
 const deviceId = randomUUID();
 const nonce = randomUUID();
 const assetId = 'QC-42';
 const eventId = 'a'.repeat(64);
 const report = {protocol: 1, id: assetId, serial: 'TEST', eventId, confirmed: true, tests: {}};
 const digest = createHash('sha256').update(JSON.stringify(report)).digest('hex');
 const message = ['APEX-PORTABLE-V1', 'qc-complete', deviceId, nonce, eventId, assetId, digest].join('\n');
 const signature = sign('sha256', Buffer.from(message), {key: privateKey, dsaEncoding: 'ieee-p1363'}).toString('base64');
 const request = {action: 'qc-complete', deviceId, nonce, eventId, assetId, signature, report};
 let used = false;
 let calls = 0;
 const app = handler('apex-portable-ssd', {
  from: table => {
   const query = {
    update: () => query,
    eq: () => query, is: () => query, gt: () => query,
    select: () => {
     if (table === 'apex_portable_devices') return query;
     assert.equal(table, 'apex_portable_challenges');
     const data = used ? [] : [{nonce}];
     used = true;
     return Promise.resolve({data});
    },
    maybeSingle: async () => ({data: {device_id: deviceId, public_key: publicKey.export({type: 'spki', format: 'pem'})}})
   };
   return query;
  },
  rpc: async (method, args) => {
   assert.equal(method, 'apex_final_qc');
   assert.equal(args.p_device_id, deviceId);
   assert.equal(args.p_request.action, 'complete');
   assert.equal(args.p_request.eventId, eventId);
   calls++;
   return {data: {ok: true, eventId}};
  }
 });
 assert.equal((await app({...request, report: {...report, serial: 'TAMPERED'}})).status, 401);
 assert.equal(used, false);
 assert.equal((await app(request)).status, 200);
 assert.equal((await app(request)).status, 409);
 assert.equal(calls, 1);
});
