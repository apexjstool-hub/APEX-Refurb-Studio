-- Atomic dispatch, return and inspection against the existing inventory and workflow.
create or replace function public.apex_microdream_dispatch(p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 kind text := p_command->>'type';
 ref text := btrim(coalesce(p_command->>'reference',''));
 ids jsonb := p_command->'assetIds';
 destination text := coalesce(p_command->>'destination','');
 actor text;
 at text := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
 w jsonb;
 shipments jsonb;
 drafts jsonb;
 draft jsonb;
 draft_pos integer;
 previous_ref text;
 shipment jsonb;
 manifest jsonb;
 row_data jsonb;
 asset record;
 job jsonb;
 task jsonb;
 part jsonb;
 part_pos integer;
 shipment_pos integer;
 row_pos integer;
 orders jsonb;
 order_row record;
 line_row record;
 path text[];
 remainder integer;
 fill integer;
 location text;
 cost bigint;
begin
 if auth.uid() is null or not public.apex_is_staff() then
  raise exception 'Staff authorisation required' using errcode='42501';
 end if;
 actor := coalesce(auth.jwt()->>'email',auth.uid()::text);
 if kind is null or kind not in ('confirmMicrodreamDispatch','returnMicrodreamAssets',
 'inspectMicrodreamAssets','recordMicrodreamCost','renameMicrodreamReference','undoMicrodreamDispatch') then raise exception 'Invalid Microdream action'; end if;
 select document into strict w from public.apex_refurb_workflow where singleton_id=1 for update;
 shipments := coalesce(w->'resprayPallets','[]'::jsonb);
 drafts := coalesce(w->'resprayAssignments','[]'::jsonb);
 if kind='renameMicrodreamReference' then
  if ref !~ '^[-A-Za-z0-9/._ ]{1,75}$' then raise exception 'Enter a valid Microdream reference'; end if;
  select x,n-1 into draft,draft_pos from jsonb_array_elements(drafts) with ordinality t(x,n)
   where x->>'id'=p_command->>'assignmentId' and x->>'palletName' like 'REF:%';
  select x,n-1 into shipment,shipment_pos from jsonb_array_elements(shipments) with ordinality t(x,n)
   where x->>'id'=p_command->>'dispatchId' and x->>'dispatchVersion'='2';
  row_data := coalesce(shipment,draft);
  if row_data is null or row_data->>'updatedAt' is distinct from p_command->>'expectedUpdatedAt' then
   raise exception 'Reference changed. Refresh and retry';
  end if;
  if exists(select 1 from jsonb_array_elements(shipments||drafts) t(x) where x->>'id'<>row_data->>'id' and
   (lower(x->>'reference')=lower(ref) or lower(x->>'palletName')=lower('REF:'||ref)
    or exists(select 1 from jsonb_array_elements_text(coalesce(x->'referenceAliases','[]'::jsonb)) a(name) where lower(name)=lower(ref))))
  then raise exception 'This reference already exists'; end if;
  previous_ref := row_data->>'reference';
  if previous_ref is distinct from ref and not coalesce(row_data->'referenceAliases','[]'::jsonb) ? previous_ref then
   row_data := row_data||jsonb_build_object('referenceAliases',coalesce(row_data->'referenceAliases','[]'::jsonb)||jsonb_build_array(previous_ref));
  end if;
  row_data := row_data||jsonb_build_object('reference',ref,'palletName','REF:'||ref,'updatedAt',at);
  if shipment_pos is null then
   draft := row_data;
   drafts := jsonb_set(drafts,array[draft_pos::text],draft);
  else
   shipment := row_data||jsonb_build_object('events',row_data->'events'||jsonb_build_array(
      jsonb_build_object('type',kind,'previousReference',previous_ref,'reference',ref,'at',at,'by',actor,'assetIds','[]'::jsonb)));
   shipments := jsonb_set(shipments,array[shipment_pos::text],shipment);
  end if;
  w := w||jsonb_build_object('resprayPallets',shipments,'resprayAssignments',drafts);
  perform set_config('apex.microdream_dispatch_write','on',true);
  update public.apex_refurb_workflow set document=w,revision=revision+1,updated_at=now(),updated_by=auth.uid() where singleton_id=1;
  perform set_config('apex.microdream_dispatch_write','off',true);
  return jsonb_build_object('ok',true,'dispatch',shipment,'assignment',draft,'workflow',w);
 end if;
 if kind='confirmMicrodreamDispatch' then
  if ref !~ '^[-A-Za-z0-9/._ ]{1,75}$' then raise exception 'Enter a valid Microdream reference'; end if;
  if exists(select 1 from jsonb_array_elements(shipments) t(x)
   where lower(x->>'reference')=lower(ref) or lower(x->>'palletName')=lower('REF:'||ref)
    or exists(select 1 from jsonb_array_elements_text(coalesce(x->'referenceAliases','[]'::jsonb)) a(name) where lower(name)=lower(ref))) then
   raise exception 'This reference already exists';
  end if;
  select x into draft from jsonb_array_elements(drafts) t(x) where lower(x->>'palletName')=lower('REF:'||ref);
  if p_command ? 'expectedAssignmentId' and (
   draft is null or draft->>'id' is distinct from p_command->>'expectedAssignmentId'
   or draft->>'updatedAt' is distinct from p_command->>'expectedUpdatedAt'
   or draft->'assetIds' is distinct from ids
  ) then raise exception 'Reference changed. Refresh before dispatching'; end if;
  shipment := jsonb_build_object('id',gen_random_uuid(),'dispatchVersion',2,'palletName','REF:'||ref,
   'reference',ref,'referenceAliases',coalesce(draft->'referenceAliases','[]'::jsonb),'status','Dispatched','dispatchedAt',at,'dispatchedBy',actor,'events',coalesce(draft->'dispatchEvents','[]'::jsonb));
  if draft->>'costPence' is not null then shipment:=shipment||jsonb_build_object('costPence',draft->'costPence');end if;
  manifest := '[]'::jsonb;
 else
  select x,n-1 into shipment,shipment_pos from jsonb_array_elements(shipments) with ordinality t(x,n)
   where x->>'dispatchVersion'='2' and x->>'id'=p_command->>'dispatchId';
  if shipment is null or shipment->>'updatedAt' is distinct from p_command->>'expectedUpdatedAt' then
   raise exception 'Dispatch changed. Refresh and retry';
  end if;
  ref := shipment->>'reference';
  manifest := shipment->'manifest';
 end if;
 if kind='undoMicrodreamDispatch' then
  if shipment->>'status' is distinct from 'Dispatched' or exists(select 1 from jsonb_array_elements(manifest) t(x) where x ? 'returnedAt' or x ? 'inspectedAt')
   then raise exception 'Undo is only available before any devices are returned'; end if;
  if exists(select 1 from jsonb_array_elements(drafts) t(x) where lower(x->>'palletName')=lower(shipment->>'palletName'))
   then raise exception 'An existing preparing reference conflicts with this dispatch'; end if;
  select jsonb_agg(x->>'assetId') into ids from jsonb_array_elements(manifest) t(x);
 end if;
 if kind='recordMicrodreamCost' then
  if coalesce(p_command->>'cost','') !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' then raise exception 'Enter a valid GBP amount'; end if;
  cost := ((p_command->>'cost')::numeric*100)::bigint;
  shipment := shipment||jsonb_build_object('costPence',cost);
  ids := '[]'::jsonb;
 else
  if jsonb_typeof(ids) is distinct from 'array' then raise exception 'Choose 1–300 different assets'; end if;
  if jsonb_array_length(ids) not between 1 and 300
   or jsonb_array_length(ids)<>(select count(distinct x) from jsonb_array_elements_text(ids) t(x)) then
   raise exception 'Choose 1–300 different assets';
  end if;
  if kind='returnMicrodreamAssets' and destination<>'' and not exists(
   select 1 from public.apex_inventory_meta m cross join lateral jsonb_array_elements_text(m.locations) t(x)
   where m.singleton_id=1 and x=destination
  ) then raise exception 'Choose a saved destination'; end if;
  if kind='inspectMicrodreamAssets' and p_command->'confirmChecked' is distinct from 'true'::jsonb then
   raise exception 'Confirm the respray inspection first';
  end if;
  for asset in select i.id,a.payload from jsonb_array_elements_text(ids) i(id)
   join public.apex_assets a on a.id=i.id order by a.id for update of a loop
   if asset.payload->>'deletedAt' is not null then raise exception 'Asset % unavailable',asset.id; end if;
   job := w->'jobs'->asset.id;
   if kind='confirmMicrodreamDispatch' then
    if exists(select 1 from jsonb_array_elements(drafts) t(x)
        where x->>'id' is distinct from draft->>'id' and x->'assetIds' ? asset.id)
     or exists(select 1 from jsonb_array_elements(shipments) t(x), lateral jsonb_array_elements(x->'manifest') m(y)
       where x->>'status' in ('Dispatched','Returned','Partially returned') and y->>'assetId'=asset.id and y->>'inspectedAt' is null)
    then raise exception 'Asset % is already assigned to Microdream',asset.id; end if;
    if jsonb_typeof(job->'parts') is distinct from 'array' then raise exception 'Refurbishment requirements unknown for %',asset.id; end if;
    if job->>'status' in ('Completed','On Hold') or nullif(btrim(asset.payload->>'model'),'') is null then
     raise exception 'Asset % is unavailable for respray paperwork',asset.id;
    end if;
    if exists(select 1 from jsonb_array_elements(job->'parts') t(x)
     where coalesce(btrim(x->>'name'),'')='' or coalesce(x->>'qty','') !~ '^[1-9][0-9]{0,3}$'
     or coalesce(x->>'fitted','') !~ '^[0-9]{1,4}$') then
     raise exception 'Refurbishment requirements unknown for %',asset.id;
    end if;
    if exists(
     select 1 from jsonb_array_elements(job->'parts') t(x)
     cross join lateral (select regexp_replace(lower(translate(x->>'name','–—_-','    ')),'[[:space:]]+',' ','g') as name) n
     where (x->>'fitted')::integer<(x->>'qty')::integer and
      ((n.name !~ '\m(respray|re spray|repaint|re paint|paint|painting|smart[[:space:]]*key)\M')
       or exists(select 1 from regexp_split_to_table(n.name,'[[:space:]]*(\+|&|\mand\M)[[:space:]]*') seg
         where btrim(seg) ~ '^((new|replacement) )?((uk|united kingdom|british) )?keyboard( replacement)?$'))
    ) then raise exception 'Replacement parts still outstanding for %',asset.id; end if;
    select jsonb_agg(jsonb_build_object('partId',x->>'id','name',x->>'name','qty',x->'qty')) into task
    from jsonb_array_elements(job->'parts') t(x)
    where lower(translate(x->>'name','–—_-','    ')) ~ '\m(respray|re[[:space:]]+spray|repaint|re[[:space:]]+paint|paint|painting)\M'
      and (x->>'fitted')::integer < (x->>'qty')::integer;
    if task is null then raise exception 'No outstanding respray for %',asset.id; end if;
    row_data := jsonb_build_object('assetId',asset.id,'originalPallet',coalesce(asset.payload->>'pallet',''),
     'previousLocation',coalesce(asset.payload->>'location','Unassigned'),'manufacturer',asset.payload->>'manufacturer',
     'model',asset.payload->>'model','serial',asset.payload->>'serial','productType',
     coalesce(nullif(asset.payload->>'productType',''),asset.payload->>'category'),'parts',task);
    manifest := manifest||jsonb_build_array(row_data);
    location := 'Microdream';
   else
    select x,n-1 into row_data,row_pos from jsonb_array_elements(manifest) with ordinality t(x,n) where x->>'assetId'=asset.id;
    if row_data is null then raise exception 'Asset % is outside this dispatch',asset.id; end if;
    if kind='undoMicrodreamDispatch' then
     if lower(coalesce(asset.payload->>'location',''))<>'microdream' or lower(coalesce(asset.payload->>'pallet',''))<>lower(coalesce(row_data->>'originalPallet',''))
      then raise exception '% moved or changed pallet after dispatch. Refresh and review its inventory record',asset.id; end if;
     location := coalesce(nullif(row_data->>'previousLocation',''),'Unassigned');
    elsif kind='returnMicrodreamAssets' then
     if row_data ? 'returnedAt' then raise exception 'Asset % is already returned',asset.id; end if;
     location := coalesce(nullif(destination,''),nullif(row_data->>'previousLocation',''),'Unassigned');
     row_data := row_data||jsonb_build_object('returnedAt',at,'destination',location);
    else
     if not row_data ? 'returnedAt' or row_data ? 'inspectedAt' then
      raise exception 'Asset % must be returned and awaiting inspection',asset.id;
     end if;
     for task in select x from jsonb_array_elements(row_data->'parts') t(x) loop
      select x,n-1 into part,part_pos from jsonb_array_elements(job->'parts') with ordinality t(x,n)
      where x->>'id'=task->>'partId';
      if part is null or part->'qty' is distinct from task->'qty'
       or lower(translate(part->>'name','–—_-','    ')) !~ '\m(respray|re[[:space:]]+spray|repaint|re[[:space:]]+paint|paint|painting)\M'
      then raise exception 'Respray requirement changed for %',asset.id; end if;
      remainder := (part->>'qty')::integer-(part->>'received')::integer;
      orders := w->'orders';
      for order_row in select x,n-1 as pos from jsonb_array_elements(orders) with ordinality t(x,n) where x->>'status'<>'Draft' loop
       for line_row in select x,n-1 as pos from jsonb_array_elements(order_row.x->'lines') with ordinality t(x,n)
        where x->>'assetId'=asset.id and x->>'partId'=task->>'partId' loop
        fill := least(remainder,greatest(0,(line_row.x->>'qty')::integer-(line_row.x->>'received')::integer));
        if fill>0 then
         path := array[order_row.pos::text,'lines',line_row.pos::text,'received'];
         orders := jsonb_set(orders,path,to_jsonb((line_row.x->>'received')::integer+fill));
         orders := jsonb_set(orders,array[order_row.pos::text,'updatedAt'],to_jsonb(at));
         remainder := remainder-fill;
        end if;
       end loop;
      end loop;
      w := jsonb_set(w,'{orders}',orders);
      job := jsonb_set(job,array['parts',part_pos::text],part||jsonb_build_object(
       'received',part->'qty','fitted',part->'qty','lastReceivedAt',at,'lastReceivedBy',actor,
       'lastProgressAt',at,'lastProgressBy',actor));
     end loop;
     w := jsonb_set(w,array['jobs',asset.id],job||jsonb_build_object('updatedAt',at));
     row_data := row_data||jsonb_build_object('inspectedAt',at);
     location := coalesce(asset.payload->>'location','Unassigned');
    end if;
    manifest := jsonb_set(manifest,array[row_pos::text],row_data);
   end if;
   update public.apex_assets set payload=payload||jsonb_build_object('location',location,'updatedAt',at,
    'history',coalesce(payload->'history','[]'::jsonb)||jsonb_build_array(
     jsonb_build_object('id',gen_random_uuid(),'type',kind,'detail',ref,'at',at,'by',actor)
    )) where id=asset.id;
  end loop;
  if exists(select 1 from jsonb_array_elements_text(ids) t(x) where not exists(select 1 from public.apex_assets where id=x)) then
   raise exception 'An asset is unavailable';
  end if;
  if kind='confirmMicrodreamDispatch' and draft is not null then
   draft := jsonb_set(draft,'{assetIds}',(select coalesce(jsonb_agg(x),'[]'::jsonb)
    from jsonb_array_elements_text(draft->'assetIds') t(x) where not ids ? x));
   select coalesce(jsonb_agg(x),'[]'::jsonb) into drafts from jsonb_array_elements(drafts) t(x) where x->>'id'<>draft->>'id';
   if jsonb_array_length(draft->'assetIds')>0 then drafts := jsonb_build_array(draft)||drafts; end if;
  end if;
  if kind not in ('confirmMicrodreamDispatch','undoMicrodreamDispatch') then
   shipment := shipment||jsonb_build_object('status',case
    when not exists(select 1 from jsonb_array_elements(manifest) t(x) where not x ? 'inspectedAt') then 'Completed'
    when not exists(select 1 from jsonb_array_elements(manifest) t(x) where not x ? 'returnedAt') then 'Returned'
    else 'Partially returned' end);
  end if;
 end if;
 shipment := shipment||jsonb_build_object('manifest',manifest,'updatedAt',at,'events',shipment->'events'||jsonb_build_array(
  jsonb_build_object('type',kind,'at',at,'by',actor,'assetIds',ids,'destination',destination,'costPence',cost)));
 if kind='undoMicrodreamDispatch' then
  draft := jsonb_build_object('id',shipment->>'id','palletName',shipment->>'palletName','reference',ref,
   'referenceAliases',coalesce(shipment->'referenceAliases','[]'::jsonb),'assetIds',ids,
   'sourcePallets',(select coalesce(jsonb_agg(distinct x->>'originalPallet') filter(where coalesce(x->>'originalPallet','')<>''),'[]'::jsonb) from jsonb_array_elements(manifest) t(x)),
   'updatedAt',at,'updatedBy',actor,'dispatchEvents',shipment->'events');
  if shipment->>'costPence' is not null then draft:=draft||jsonb_build_object('costPence',shipment->'costPence');end if;
  drafts := jsonb_build_array(draft)||drafts;
  shipments := shipments-shipment_pos;
  shipment := null;
 elsif shipment_pos is null then shipments := jsonb_build_array(shipment)||shipments;
 else shipments := jsonb_set(shipments,array[shipment_pos::text],shipment); end if;
 w := w||jsonb_build_object('resprayPallets',shipments,'resprayAssignments',drafts);
 perform set_config('apex.microdream_dispatch_write','on',true);
 update public.apex_refurb_workflow set document=w,revision=revision+1,updated_at=now(),updated_by=auth.uid() where singleton_id=1;
 perform set_config('apex.microdream_dispatch_write','off',true);
 return jsonb_build_object('ok',true,'dispatch',shipment,'assignment',case when kind='undoMicrodreamDispatch' then draft else null end,'workflow',w);
end $$;
revoke all on function public.apex_microdream_dispatch(jsonb) from public,anon;
grant execute on function public.apex_microdream_dispatch(jsonb) to authenticated;

-- Version 4.4.68 and generic workflow saves can retain dispatch records but cannot edit them.
create or replace function public.apex_protect_microdream_dispatch()
returns trigger language plpgsql set search_path='' as $$
begin
 if current_setting('apex.microdream_dispatch_write',true) is distinct from 'on'
  and jsonb_path_query_array(old.document,'$.resprayPallets[*] ? (@.dispatchVersion == 2)') is distinct from
      jsonb_path_query_array(new.document,'$.resprayPallets[*] ? (@.dispatchVersion == 2)') then
  raise exception 'Dispatch records can only be changed by Microdream Dispatch Manager';
 end if;
 return new;
end $$;
revoke all on function public.apex_protect_microdream_dispatch() from public,anon,authenticated;
create trigger apex_protect_microdream_dispatch before update of document on public.apex_refurb_workflow
 for each row execute function public.apex_protect_microdream_dispatch();
