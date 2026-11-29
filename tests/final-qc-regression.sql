-- Run only on an isolated database, or in a transaction that is rolled back.
insert into auth.users(id) values ('10000000-0000-0000-0000-000000000009');
insert into public.apex_staff(user_id,active,role) values ('10000000-0000-0000-0000-000000000009',true,'staff');
insert into public.apex_assets(id,payload) values ('APEX-QC-TEST-4462',
 '{"id":"APEX-QC-TEST-4462","model":"Fixture","serial":"TEST-42","location":"Inspection","pallet":"IR-560",
 "createdAt":"2026-01-01","diagnosticTests":{"touchscreen":{"status":"fail","comment":"Original defect"}},
 "history":[{"type":"Intake","detail":"Initial inspection","at":"2026-01-01T00:00:00Z"}]}');
insert into public.apex_portable_devices(device_id,label,public_key,created_by)
 values ('10000000-0000-4000-8000-000000000009','QC fixture',repeat('x',100),'10000000-0000-0000-0000-000000000009');

do $$
declare
 lookup_request jsonb := '{"protocol":1,"action":"lookup","id":"APEX-QC-TEST-4462","serial":"TEST-42"}';
 complete_request jsonb;
 lookup_result jsonb;
 revision text;
 event_id text;
 retests jsonb;
 asset jsonb;
 job jsonb;
 device uuid := '10000000-0000-4000-8000-000000000009';
begin
 begin
  perform public.apex_final_qc(lookup_request);
  raise exception 'Unauthenticated lookup was accepted';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000009',true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 begin
  perform public.apex_final_qc(lookup_request,device);
  raise exception 'Staff could impersonate an SSD';
 exception when insufficient_privilege then null;
 end;

 lookup_result:=public.apex_final_qc(lookup_request);
 if lookup_result#>>'{record,tests,touchscreen,comment}' is distinct from 'Original defect'
   or not (lookup_result#>'{record,requiredTests}' ? 'touchscreen') then
  raise exception 'Missing original failed test or note';
 end if;
 revision:=lookup_result#>>'{record,revision}';
 event_id:=encode(sha256(convert_to('[{"id":"APEX-QC-TEST-4462","serial":"TEST-42"},"'||revision||'"]','UTF8')),'hex');
 select jsonb_object_agg(check_name,jsonb_build_object('status','pass','comment','Retested'))
  into retests from jsonb_array_elements_text(lookup_result#>'{record,requiredTests}') as checks(check_name);
 complete_request:=lookup_request||jsonb_build_object('action','complete','revision',revision,'eventId',event_id,
  'tests',retests,'confirmed',true);
 begin
  perform public.apex_final_qc(complete_request||jsonb_build_object('tests',retests-'touchscreen'));
  raise exception 'Incomplete required test was accepted';
 exception when raise_exception then
  if sqlerrm not like 'Every required retest%' then raise; end if;
 end;

 update public.apex_refurb_workflow set document=jsonb_set(document,'{jobs,APEX-QC-TEST-4462}',
  '{"assetId":"APEX-QC-TEST-4462","status":"Awaiting Parts","parts":[{"name":"Digitiser","qty":1,"received":1,"fitted":0}],"notes":"Keep this note"}',true)
  where singleton_id=1;
 begin
  perform public.apex_final_qc(complete_request);
  raise exception 'Stale revision was accepted';
 exception when raise_exception then
  if sqlerrm not like 'Asset or refurbishment work changed%' then raise; end if;
 end;
 revision:=public.apex_final_qc(lookup_request)#>>'{record,revision}';
 event_id:=encode(sha256(convert_to('[{"id":"APEX-QC-TEST-4462","serial":"TEST-42"},"'||revision||'"]','UTF8')),'hex');
 complete_request:=complete_request||jsonb_build_object('revision',revision,'eventId',event_id);
 begin
  perform public.apex_final_qc(complete_request);
  raise exception 'Outstanding refurbishment work was accepted';
 exception when raise_exception then
  if sqlerrm not like 'Resolve outstanding refurbishment work%' then raise; end if;
 end;
 update public.apex_refurb_workflow set document=jsonb_set(document,'{jobs,APEX-QC-TEST-4462,parts,0,fitted}','1')
  where singleton_id=1;
 perform set_config('request.jwt.claim.role','service_role',true);
 perform set_config('request.jwt.claim.sub','',true);
 revision:=public.apex_final_qc(lookup_request,device)#>>'{record,revision}';
 event_id:=encode(sha256(convert_to('[{"id":"APEX-QC-TEST-4462","serial":"TEST-42"},"'||revision||'"]','UTF8')),'hex');
 complete_request:=complete_request||jsonb_build_object('revision',revision,'eventId',event_id);
 if public.apex_final_qc(complete_request,device) is distinct from jsonb_build_object(
  'ok',true,'protocol',1,'eventId',event_id,'assetId','APEX-QC-TEST-4462','completed',true,'location','Completed QA') then
  raise exception 'Completion acknowledgement did not match Diagnostics contract';
 end if;
 perform public.apex_final_qc(complete_request,device);
 select payload into strict asset from public.apex_assets where id='APEX-QC-TEST-4462';
 select document#>'{jobs,APEX-QC-TEST-4462}' into strict job from public.apex_refurb_workflow where singleton_id=1;
 if asset->>'location' is distinct from 'Completed QA' or asset->>'pallet' is distinct from 'IR-560'
  or asset->>'status' is distinct from 'Processed'
  or asset#>>'{diagnosticTests,touchscreen,status}' is distinct from 'pass'
  or asset#>>'{history,1,previousTests,touchscreen,comment}' is distinct from 'Original defect'
  or job->>'notes' is distinct from 'Keep this note' or job->>'status' is distinct from 'Completed'
  or job#>>'{qc,Hardware retest}' is distinct from 'true' or jsonb_array_length(asset->'history')<>2 then
  raise exception 'Asset, refurbishment or history did not survive the atomic transition';
 end if;
 update public.apex_portable_devices set revoked_at=now() where device_id=device;
 begin
  perform public.apex_final_qc(lookup_request,device);
  raise exception 'Revoked SSD was accepted';
 exception when insufficient_privilege then null;
 end;
end $$;
