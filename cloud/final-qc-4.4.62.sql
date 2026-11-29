create table public.apex_final_qc_receipts (
 event_id text primary key,
 asset_id text not null,
 serial text not null,
 asset_created_at text,
 completed_at timestamptz not null default now(),
 staff_id uuid,
 device_id uuid,
 evidence jsonb not null
);
alter table public.apex_final_qc_receipts enable row level security;
revoke all on public.apex_final_qc_receipts from public, anon, authenticated;

create function public.apex_final_qc(p_request jsonb, p_device_id uuid default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 tag text := upper(btrim(p_request->>'id'));
 serial_number text := upper(btrim(p_request->>'serial'));
 action text := p_request->>'action';
 event_id text := p_request->>'eventId';
 supplied_revision text := p_request->>'revision';
 asset public.apex_assets;
 meta public.apex_inventory_meta;
 flow public.apex_refurb_workflow;
 job jsonb;
 old_tests jsonb;
 retests jsonb := '{}'::jsonb;
 result jsonb;
 test_key text;
 test_status text;
 revision_token text;
 history_event jsonb;
 message text := 'Hardware retest passed. Refurbishment signed off and asset moved to Completed QA.';
 actor text := 'APEX Diagnostics';
 changed_at timestamptz := clock_timestamp();
 assigned boolean;
 in_transit boolean;
 known constant text[] := array['display','touchscreen','keyboard','pointer','audio','microphone',
  'camera','wifi','bluetooth','battery','physical','system','hardware','health','gauntlet','advanced','cosmetics'];
 required text[] := array['display','keyboard','pointer','audio','microphone','camera',
  'wifi','bluetooth','battery','physical','system','cosmetics'];
begin
 if p_device_id is null then
  if not coalesce(public.apex_is_staff(),false) then
   raise exception 'Approved staff session required' using errcode='42501';
  end if;
 elsif coalesce(auth.role(),'') <> 'service_role' then
  raise exception 'Signed SSD authentication required' using errcode='42501';
 else
  perform 1 from public.apex_portable_devices where device_id=p_device_id and revoked_at is null for share;
  if not found then raise exception 'SSD not authorised' using errcode='42501'; end if;
 end if;
 if p_request->'protocol' is distinct from '1'::jsonb or coalesce(action,'') not in ('lookup','complete')
    or tag is null or tag !~ '^[-A-Z0-9_./]{2,80}$' or serial_number is null
    or length(serial_number) not between 1 and 90
    or serial_number ~ '^(UNKNOWN|NONE|N/A|DEFAULT STRING|NOT REPORTED|TO BE FILLED.*)$'
    or pg_column_size(p_request)>32768 then
  raise exception 'Invalid Final QC request or asset identity' using errcode='22023';
 end if;

 -- Lock in the same order as the inventory location RPC. Lookup uses row
 -- share locks so its revision covers the same records as completion.
 if action='complete' then
  select * into strict meta from public.apex_inventory_meta where singleton_id=1 for update;
  select * into asset from public.apex_assets where id=tag for update;
 else
  select * into strict meta from public.apex_inventory_meta where singleton_id=1 for share;
  select * into asset from public.apex_assets where id=tag for share;
 end if;
 if asset.id is null or asset.payload->>'deletedAt' is not null
   or upper(btrim(asset.payload->>'serial')) is distinct from serial_number then
  raise exception 'No active asset matches that asset tag and serial';
 end if;
 if action='complete' then
  select * into strict flow from public.apex_refurb_workflow where singleton_id=1 for update;
 else
  select * into strict flow from public.apex_refurb_workflow where singleton_id=1 for share;
 end if;
 job:=flow.document->'jobs'->tag;
 old_tests:=case when jsonb_typeof(asset.payload->'diagnosticTests')='object'
  then asset.payload->'diagnosticTests' else '{}'::jsonb end;
 for test_key in select key from jsonb_each(old_tests)
  where lower(coalesce(value->>'status',value#>>'{}'))='fail'
 loop
  if not (test_key=any(known)) then raise exception 'Review unrecognised failed tests in Studio';end if;
  if not (test_key=any(required)) then required:=array_append(required,test_key);end if;
 end loop;
 assigned:=exists(select 1 from jsonb_array_elements(coalesce(flow.document->'resprayAssignments','[]')) a
  where a->'assetIds' ? tag);
 in_transit:=exists(select 1 from jsonb_array_elements(coalesce(flow.document->'resprayPallets','[]')) p
  cross join lateral jsonb_array_elements(coalesce(p->'manifest','[]')) m
  where p->>'status' in ('Dispatched','Returned') and m->>'assetId'=tag);
 revision_token:=encode(sha256(convert_to(
  jsonb_build_array(asset.revision,asset.payload,job,assigned,in_transit)::text,'UTF8')),'hex');
 if action='lookup' then
  return jsonb_build_object('ok',true,'record',jsonb_build_object('protocol',1,'id',tag,
   'serial',serial_number,'revision',revision_token,'tests',old_tests,'requiredTests',required,'notFitted','[]'::jsonb));
 end if;
 if p_request->'confirmed' is distinct from 'true'::jsonb or supplied_revision is null
    or supplied_revision !~ '^[a-f0-9]{64}$' or event_id is distinct from encode(sha256(convert_to(
    '[{"id":'||to_json(tag)::text||',"serial":'||to_json(serial_number)::text||'},'||to_json(supplied_revision)::text||']','UTF8')),'hex') then
  raise exception 'Invalid completion event' using errcode='22023';
 end if;
 result:=jsonb_build_object('ok',true,'protocol',1,'eventId',event_id,'assetId',tag,'completed',true,'location','Completed QA');
 if exists(select 1 from public.apex_final_qc_receipts r where r.event_id=p_request->>'eventId'
   and r.asset_id=tag and r.serial=serial_number and r.asset_created_at is not distinct from asset.payload->>'createdAt') then
  return result;
 end if;
 if supplied_revision is distinct from revision_token then raise exception 'Asset or refurbishment work changed. Reload Final QC';end if;
 if lower(btrim(asset.payload->>'location'))='completed qa' or exists(
  select 1 from jsonb_array_elements(meta.pallets) p
  where lower(p->>'name')=lower(asset.payload->>'pallet') and lower(p->>'storageLocation')='completed qa'
 ) then raise exception 'This asset is already in Completed QA';end if;
 if job->>'status'='On Hold' or assigned or in_transit or exists(
  select 1 from jsonb_array_elements(coalesce(job->'parts','[]')) p
  where coalesce(p->>'name','') !~* '\msmart[[:space:]_-]*key\M'
   and case when coalesce(p->>'qty','') ~ '^[0-9]{1,4}$' and coalesce(p->>'fitted','') ~ '^[0-9]{1,4}$'
    then (p->>'qty')::int<1 or (p->>'fitted')::int<(p->>'qty')::int else true end
 ) then raise exception 'Resolve outstanding refurbishment work before completing Final QC';end if;
 if jsonb_typeof(p_request->'tests') is distinct from 'object' then
  raise exception 'Missing retest results' using errcode='22023';
 end if;
 foreach test_key in array known loop
  test_status:=lower(coalesce(p_request->'tests'->test_key->>'status',p_request->'tests'->>test_key,''));
  if (test_key=any(required) and test_status<>'pass') or test_status='fail' then
   raise exception 'Every required retest must pass and all new faults must be resolved';
  end if;
  if test_status in ('pass','unsupported') then
   retests:=retests||jsonb_build_object(test_key,jsonb_build_object('status',test_status,
    'source',actor,'comment',left(btrim(coalesce(p_request->'tests'->test_key->>'comment','')),1200)));
  end if;
 end loop;
 history_event:=jsonb_build_object('id',event_id,'type','Final QC','detail',message,'at',changed_at,
  'by',actor,'previousTests',old_tests,'retests',retests,'fromLocation',asset.payload->'location');
 update public.apex_assets set payload=asset.payload||jsonb_build_object('location','Completed QA',
  'status','Processed','updatedAt',changed_at,'diagnosticTests',old_tests||retests,'history',
  coalesce(asset.payload->'history','[]')||jsonb_build_array(history_event)) where id=tag;

 job:=coalesce(job,jsonb_build_object('assetId',tag,'parts','[]'::jsonb,'notes','','priority','Normal',
  'technician','','createdAt',changed_at));
 job:=job||jsonb_build_object('status','Completed','updatedAt',changed_at,'qc',
  coalesce(job->'qc','{}')||'{"Visual inspection":true,"Required parts fitted":true,"Hardware retest":true,"Final clean & sign-off":true}'::jsonb);
 update public.apex_refurb_workflow set document=flow.document||jsonb_build_object(
  'jobs',coalesce(flow.document->'jobs','{}')||jsonb_build_object(tag,job),
  'audit',jsonb_build_array(jsonb_build_object('id',event_id,'assetId',tag,'type','Completed QA sign-off',
   'detail',message,'at',changed_at,'by',actor))||coalesce(flow.document->'audit','[]')),
  revision=flow.revision+1,updated_at=changed_at,updated_by=auth.uid() where singleton_id=1;
 update public.apex_inventory_meta set locations=locations||'["Completed QA"]'::jsonb,revision=meta.revision+1
  where singleton_id=1 and not exists(select 1 from jsonb_array_elements_text(meta.locations) l where lower(l)='completed qa');
 insert into public.apex_final_qc_receipts values(event_id,tag,serial_number,asset.payload->>'createdAt',
  changed_at,auth.uid(),p_device_id,history_event);
 return result;
end;
$$;
revoke all on function public.apex_final_qc(jsonb,uuid) from public, anon;
grant execute on function public.apex_final_qc(jsonb,uuid) to authenticated, service_role;
