'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');

async function freePort() {
 const socket = net.createServer();
 await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
 const port = socket.address().port;
 await new Promise(resolve => socket.close(resolve));
 return port;
}

test('Diagnostics protocol over LAN preserves evidence and transfers exactly once', async t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-final-qc-'));
 const port = await freePort();
 const file = path.join(dir, 'inventory.json');
 const oldResult = {status: 'fail', comment: 'Digitiser has a dead region'};
 const asset = {id: 'QC-42', serial: 'TEST-42', model: 'Fixture', location: 'Inspection', pallet: 'IR-560',
  diagnosticTests: {touchscreen: oldResult}, history: [{type: 'Intake', at: new Date().toISOString(), detail: 'Initial check'}]};
 const job = {assetId: asset.id, status: 'Ready for QC', notes: 'Keep the original refurb notes',
  parts: [{name: 'Digitiser', qty: 1, received: 1, fitted: 1}], qc: {}};
 fs.writeFileSync(file, JSON.stringify({items: [asset], operations: {jobs: {[asset.id]: job}}}));
 const child = spawn(process.execPath, [path.join(__dirname, '../hub/server.js')], {
  env: {...process.env, APEX_HUB_HOST: '127.0.0.1', APEX_HUB_BROADCAST: '0',
   APEX_HUB_PORT: String(port), APEX_HUB_DISCOVERY_PORT: String(await freePort()), APEX_HUB_DATA_DIR: dir}
 });
 t.after(async () => {
  if (child.exitCode === null && child.signalCode === null) {
   const exited = new Promise(resolve => child.once('exit', resolve));
   child.kill();
   await exited;
  }
  fs.rmSync(dir, {recursive: true, force: true});
 });
 const url = 'http://127.0.0.1:' + port;
 let online = false;
 for (let attempt = 0; attempt < 60 && !online; attempt++) {
  online = await fetch(url + '/health').then(r => r.ok).catch(() => false);
  if (!online) await new Promise(resolve => setTimeout(resolve, 50));
 }
 assert.ok(online, 'Hub started');
 const auth = fs.readFileSync(path.join(dir, 'hub-intake-token.txt'), 'utf8').trim();
 const network = (payload, token = auth) => fetch(url + '/v1/final-qc', {
  method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
  body: JSON.stringify({protocol: 1, ...payload})
 });
 const identity = {id: asset.id, serial: asset.serial};
 assert.equal((await network({action: 'lookup', ...identity}, 'invalid')).status, 401);
 assert.equal((await network({action: 'lookup', ...identity, serial: 'OTHER'})).status, 409);
 const {record} = await (await network({action: 'lookup', ...identity})).json();
 assert.ok(record.requiredTests.includes('touchscreen'));
 assert.equal(record.tests.touchscreen.comment, oldResult.comment);
 const tests = Object.fromEntries(record.requiredTests.map(check => [check, {status: 'pass', comment: 'Retested'}]));
 const completion = (revision, evidence = tests) => ({
  action: 'complete', ...identity, revision, confirmed: true, tests: evidence,
  eventId: crypto.createHash('sha256').update(JSON.stringify([identity, revision])).digest('hex')
 });
 assert.equal((await network(completion('stale'))).status, 409);
 assert.equal((await network(completion(record.revision, {...tests, touchscreen: {status: 'unsupported'}}))).status, 409);
 const payload = completion(record.revision);
 const results = await Promise.all([network(payload), network(payload)]);
 for (const response of results) {
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {ok: true, protocol: 1, eventId: payload.eventId,
   assetId: identity.id, completed: true, location: 'Completed QA'});
 }
 const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
 assert.equal(saved.version, 1);
 assert.equal(saved.items[0].location, 'Completed QA');
 assert.equal(saved.items[0].pallet, asset.pallet);
 assert.equal(saved.items[0].diagnosticTests.touchscreen.status, 'pass');
 assert.equal(saved.items[0].history[0].type, 'Intake');
 assert.equal(saved.items[0].history[1].previousTests.touchscreen.comment, oldResult.comment);
 assert.equal(saved.operations.jobs[asset.id].status, 'Completed');
 assert.equal(saved.operations.jobs[asset.id].notes, job.notes);
 assert.ok(Object.values(saved.operations.jobs[asset.id].qc).every(value => value === true));
});
