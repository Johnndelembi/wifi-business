select set_config('request.jwt.claim.role','service_role',false);
select set_config('test.account_id',(select account_id::text from public.account_memberships where user_id='10000000-0000-4000-8000-000000000001'),false);
select set_config('test.inform_ap',public.register_inform_access_point(current_setting('test.account_id')::uuid,
 '10000000-0000-4000-8000-000000000001','NEWFIXTURE0001',null,'Fixture new AP','Fixture Guest')::text,false);
do $$ declare ap public.access_points%rowtype; other_account uuid;
begin
 select * into ap from public.access_points where id=current_setting('test.inform_ap')::uuid;
 if ap.registered_mac is not null or ap.controller_mac is not null or ap.status<>'registered'
   then raise exception 'Serial-only registration invented device identity or connection'; end if;
 begin
  perform public.prepare_inform_adoption(ap.id,ap.account_id,'10000000-0000-4000-8000-000000000001',null,null,false);
  raise exception 'TEST: setup accepted without Inform confirmation';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if; end;
 if not public.prepare_inform_adoption(ap.id,ap.account_id,'10000000-0000-4000-8000-000000000001',null,null,true)
   then raise exception 'Inform confirmation was refused'; end if;
 perform public.register_inform_access_point(ap.account_id,'10000000-0000-4000-8000-000000000001',ap.serial_number,'02:00:00:00:00:42',ap.name,ap.ssid_name);
 select account_id into other_account from public.account_memberships where user_id='10000000-0000-4000-8000-000000000002';
 begin
  perform public.register_inform_access_point(other_account,'10000000-0000-4000-8000-000000000002','OTHERFIXTURE01','02:00:00:00:00:42','Other fixture','Other Guest');
  raise exception 'TEST: duplicate MAC claimed by another account';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if; end;
 begin
  perform public.register_inform_access_point(ap.account_id,'10000000-0000-4000-8000-000000000003','AGENTFIXTURE01',null,'Agent fixture','Agent Guest');
  raise exception 'TEST: agent registered an AP';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if; end;
 perform public.prepare_inform_adoption(ap.id,ap.account_id,'10000000-0000-4000-8000-000000000001','fixture-encrypted-username','fixture-encrypted-password',true);
 if (select controller_mac from public.access_points where id=ap.id) is not null
   then raise exception 'Inform confirmation or AP credentials established ownership before adoption'; end if;
 update public.access_points set adoption_started_at=now() where id=ap.id;
 begin
  perform public.register_inform_access_point(ap.account_id,'10000000-0000-4000-8000-000000000001',ap.serial_number,'02:00:00:00:00:43',ap.name,ap.ssid_name);
  raise exception 'TEST: attempted AP identity was replaced';
 exception when raise_exception then if SQLERRM like 'TEST:%' then raise; end if; end;
 insert into public.network_operations(account_id,access_point_id,created_by,kind,status,lease_until)
   values(ap.account_id,ap.id,'10000000-0000-4000-8000-000000000001','onboard','running',now()+interval '1 minute');
 if public.prepare_inform_adoption(ap.id,ap.account_id,'10000000-0000-4000-8000-000000000001','changed-user','changed-password',true)
   then raise exception 'Running adoption credentials were replaced'; end if;
 if (select adoption_password_ciphertext from public.access_points where id=ap.id)<>'fixture-encrypted-password'
   then raise exception 'Running attempt password changed'; end if;
end; $$;
set role authenticated;
select set_config('request.jwt.claim.role','authenticated',false);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $$ begin
 if not exists(select 1 from public.access_points where id=current_setting('test.inform_ap')::uuid and registered_mac='02:00:00:00:00:42')
   then raise exception 'Owner cannot read registration identifiers'; end if;
 begin perform adoption_password_ciphertext from public.access_points;raise exception 'TEST: owner read AP password';exception when insufficient_privilege then null;end;
 begin perform adoption_username_ciphertext from public.access_points;raise exception 'TEST: owner read AP username';exception when insufficient_privilege then null;end;
 begin perform device_key_ciphertext from private.retired_ap_onboarding;raise exception 'TEST: owner read retired keys';exception when insufficient_privilege then null;end;
 begin
  perform public.prepare_inform_adoption(current_setting('test.inform_ap')::uuid,current_setting('test.account_id')::uuid,'10000000-0000-4000-8000-000000000001','forged-user','forged-password',true);
  raise exception 'TEST: browser replaced encrypted AP credentials';
 exception when insufficient_privilege then null;end;
end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $$ begin if exists(select 1 from public.access_points where id=current_setting('test.inform_ap')::uuid)
 then raise exception 'Other owner can read AP setup';end if;end; $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $$ begin if exists(select 1 from public.access_points)
 then raise exception 'Agent can read AP setup';end if;end; $$;
reset role;
