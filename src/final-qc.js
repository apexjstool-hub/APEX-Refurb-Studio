'use strict';

const {createHash} = require('node:crypto');
const diagnostics = require('./diagnostic-tests');
const workflow = require('./refurb-workflow');

const coreChecks = ['display', 'keyboard', 'pointer', 'audio', 'microphone', 'camera',
 'wifi', 'bluetooth', 'battery', 'physical', 'system', 'cosmetics'];
const location = 'Completed QA';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const failure = message => ({ok: false, error: message});

function processFinalQc(data, request) {
 const id = String(request?.id ?? '').trim().toUpperCase();
 const serial = String(request?.serial ?? '').trim().toUpperCase();
 if (request?.protocol !== 1 || !['lookup', 'complete'].includes(request.action) ||
     !/^[-A-Z0-9_./]{2,80}$/.test(id) || !serial || serial.length > 90 ||
     /^(UNKNOWN|NONE|N\/A|DEFAULT STRING|NOT REPORTED|TO BE FILLED.*)$/.test(serial)) {
  return failure('Invalid Final QC request or asset identity.');
 }

 const index = data.items.findIndex(item => item.id === id && !item.deletedAt &&
  String(item.serial ?? '').trim().toUpperCase() === serial);
 if (index < 0) return failure('No active asset matches that asset tag and serial.');
 const asset = data.items[index];
 const originalTests = diagnostics.sanitise(asset.diagnosticTests);
 const failed = Object.keys(asset.diagnosticTests ?? {}).filter(key =>
  String(asset.diagnosticTests[key]?.status ?? asset.diagnosticTests[key]).toLowerCase() === 'fail');
 if (failed.some(key => !diagnostics.allowed.includes(key))) return failure('Review unrecognised failed tests in Studio.');
 const requiredTests = [...new Set([...coreChecks, ...failed])];
 const job = data.operations.jobs[id];
 const assigned = data.operations.resprayAssignments.some(row => row.assetIds?.includes(id));
 const inTransit = data.operations.resprayPallets.some(row => ['Dispatched', 'Returned'].includes(row.status) &&
  row.manifest?.some(item => item.assetId === id));
 const revision = digest([asset, job ?? null, assigned, inTransit]);
 if (request.action === 'lookup') {
  return {ok: true, record: {protocol: 1, id, serial, revision, tests: originalTests, requiredTests, notFitted: []}};
 }

 const event = digest([{id, serial}, request.revision]);
 if (!request.revision || request.eventId !== event || request.confirmed !== true) return failure('Invalid completion event.');
 const receipt = {ok: true, protocol: 1, eventId: event, assetId: id, completed: true, location};
 const previousReceipt = data.finalQcReceipts?.[event];
 if (previousReceipt?.id === id && previousReceipt.createdAt === asset.createdAt) return receipt;
 if (request.revision !== revision) return failure('Asset or refurbishment work changed. Reload Final QC.');
 if (String(asset.location).toLowerCase() === location.toLowerCase() ||
     data.pallets.some(pallet => pallet.name === asset.pallet && String(pallet.storageLocation).toLowerCase() === location.toLowerCase())) {
  return failure('This asset is already in Completed QA.');
 }
 if (job?.status === 'On Hold' || assigned || inTransit ||
     job?.parts?.some(part => !/\bsmart[\s_-]*key\b/i.test(part.name) &&
       !(Number(part.qty) >= 1 && Number(part.fitted) >= Number(part.qty)))) {
  return failure('Resolve outstanding refurbishment work before completing Final QC.');
 }
 const tests = diagnostics.sanitise(request.tests);
 if (requiredTests.some(key => tests[key]?.status !== 'pass') ||
     Object.values(tests).some(test => test.status === 'fail')) {
  return failure('Every required retest must pass and all new faults must be resolved.');
 }

 const at = new Date().toISOString();
 const nextTests = Object.fromEntries(Object.entries(tests).filter(([, test]) => test.status !== 'not-tested'));
 const updated = {...asset, location, status: 'Processed', updatedAt: at,
  diagnosticTests: {...originalTests, ...nextTests},
  history: [...(asset.history ?? []), {
   id: event, type: 'Final QC', at, by: 'APEX Diagnostics',
   detail: 'Hardware retest passed. Refurbishment signed off and asset moved to Completed QA.',
   previousTests: originalTests, retests: nextTests, fromLocation: asset.location
  }]
 };
 const draft = structuredClone(data);
 draft.items[index] = updated;
 draft.operations = workflow.completeDiagnosticQC(draft.operations, draft.items, id);
 if (!draft.locations.some(name => name.toLowerCase() === location.toLowerCase())) draft.locations.push(location);
 draft.finalQcReceipts = {...draft.finalQcReceipts, [event]: {id, createdAt: asset.createdAt}};
 draft.version++;
 return {...receipt, draft};
}

module.exports = {processFinalQc};
