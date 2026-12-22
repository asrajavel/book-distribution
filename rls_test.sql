-- Row-rule test with fake users. Run in the SQL editor; it always rolls back.
-- Ends with the error "ALL TESTS PASSED", or the first failing check.
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ud uuid := gen_random_uuid(); ue uuid := gen_random_uuid(); uf uuid := gen_random_uuid();
  a bigint; b bigint; c bigint; d bigint; pe bigint; pf bigint; g bigint;
  bk1 bigint; bk2 bigint; pl bigint; ev bigint; ev_b bigint; en bigint; n int; t text; j jsonb;
begin
  -- Setup as postgres
  insert into auth.users (id, email) values
    (ua, 't_a@x.test'), (ub, 't_b@x.test'), (uc, 't_c@x.test'), (ud, 't_d@x.test'), (ue, 't_e@x.test'), (uf, 't_f@x.test');
  update auth.users set raw_user_meta_data = '{"avatar_url": "https://lh3.googleusercontent.com/a/e"}' where id = ue;
  update auth.users set raw_user_meta_data = '{"avatar_url": "https://evil.test/x.png"}' where id = ud;
  insert into people (user_id, email, name, phone, approved) values (ua, 't_a@x.test', 'A', '1111111111', true) returning id into a;
  insert into people (user_id, email, name, phone, approved) values (ub, 't_b@x.test', 'B', '2222222222', true) returning id into b;
  insert into people (user_id, email, name, phone, approved) values (uc, 't_c@x.test', 'C', '3333333333', true) returning id into c;
  insert into people (user_id, email, name, phone, is_admin, approved) values (ud, 't_d@x.test', 'D', '4444444444', true, true) returning id into d;
  insert into books (name, language, kind, price, code) values ('T Book 1', 'ENG', 'common', 100, 'FG99998') returning id into bk1;
  insert into books (name, language, kind, price) values ('T Book 2', 'ENG', 'rare', 250) returning id into bk2;

  -- A starts an event with B and records an entry
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'email', 't_a@x.test', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into places (name, lat, lng) values ('T Place', 12.97, 77.59) returning id into pl;
  ev := start_event(current_date, pl, array[b]);
  select count(*) into n from event_volunteers where event_id = ev;
  if n <> 2 then raise exception 'host + B should be on the event, got %', n; end if;
  en := save_entry(ev, jsonb_build_array(jsonb_build_object('book_id', bk1, 'qty', 2), jsonb_build_object('book_id', bk2, 'qty', 0)));
  select count(*) into n from entry_lines where entry_id = en;
  if n <> 1 then raise exception 'qty 0 line should be dropped, got % lines', n; end if;
  begin ev := start_event(current_date, pl, '{}'); raise exception 'second open event allowed';
  exception when unique_violation then null; end;
  update places set name = 'T Renamed' where id = pl;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'non-admin renamed a place'; end if;
  delete from event_volunteers where event_id = ev and person_id = a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'host removed self'; end if;
  begin insert into people (email, name, phone) values ('t_x@x.test', 'X', '5555555555'); raise exception 'added a person directly';
  exception when insufficient_privilege then null; end;
  select code into t from books where id = bk1;
  if t is distinct from 'FG99998' then raise exception 'book code read as %', t; end if;
  begin update books set code = 'FG99999' where id = bk1; raise exception 'changed a book code';
  exception when insufficient_privilege then null; end;
  update events set upi = 'host.a@okhdfc' where id = ev;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'host could not set UPI ID'; end if;
  begin update events set upi = '9999999999' where id = ev; raise exception 'bad UPI ID saved';
  exception when check_violation then null; end;

  -- B: open event is hidden, can't record, can start own
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'email', 't_b@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from events where id = ev;
  if n <> 0 then raise exception 'volunteer sees open event'; end if;
  begin perform save_entry(ev, jsonb_build_array(jsonb_build_object('book_id', bk1, 'qty', 1))); raise exception 'volunteer recorded entry';
  exception when raise_exception then if sqlerrm not like 'Only the host%' then raise; end if; end;
  ev_b := start_event(current_date, pl, '{}');
  begin select phone into t from people limit 1; raise exception 'phone readable';
  exception when insufficient_privilege then null; end;

  -- A closes the event
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'email', 't_a@x.test', 'role', 'authenticated')::text, true);
  perform close_event(ev, jsonb_build_object(a::text, 2.5, b::text, 1.5), ' Good crowd ');
  select hours::text into t from event_volunteers where event_id = ev and person_id = b;
  if t <> '1.5' then raise exception 'hours not saved: %', t; end if;
  select gist into t from events where id = ev;
  if t is distinct from 'Good crowd' then raise exception 'gist saved as %', t; end if;
  begin perform close_event(ev, jsonb_build_object(a::text, 2.5, b::text, 1.5), repeat('x', 501)); raise exception 'gist over 500 saved';
  exception when check_violation then null; end;

  -- B now sees it but can't change it
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'email', 't_b@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from entry_lines l join entries e on e.id = l.entry_id where e.event_id = ev;
  if n <> 1 then raise exception 'volunteer cannot see closed event lines'; end if;
  update events set date = current_date - 1 where id = ev;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'volunteer edited event'; end if;
  update events set upi = 'b@okaxis' where id = ev;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'volunteer changed UPI ID'; end if;
  select upi into t from events where id = ev;
  if t is distinct from 'host.a@okhdfc' then raise exception 'UPI ID read as %', t; end if;
  delete from entries where event_id = ev;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'volunteer deleted entry'; end if;

  -- C sees neither event
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'email', 't_c@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from events where id in (ev, ev_b);
  if n <> 0 then raise exception 'outsider sees events'; end if;
  -- but C gets the totals: 2 books, 2.5 event hours (the longest), 4 volunteer hours, books shared by hours; B's open event has no books yet
  j := analytics(current_date, current_date);
  select count(*) into n from jsonb_array_elements(j -> 'places') x where (x ->> 'id')::bigint = pl
    and (x ->> 'n')::numeric = 2 and (x ->> 'ph')::numeric = 2.5 and (x ->> 'vh')::numeric = 4;
  if n <> 1 then raise exception 'analytics place totals: %', j -> 'places'; end if;
  select count(*) into n from jsonb_array_elements(j -> 'people') x where ((x ->> 'id')::bigint, (x ->> 'h')::numeric, (x ->> 'n')::numeric) in ((a, 2.5, 1.25), (b, 1.5, 0.75));
  if n <> 2 then raise exception 'analytics people totals: %', j -> 'people'; end if;
  j := analytics('1990-01-01', '1990-01-07');
  if (j ->> 'events')::int <> 0 or j -> 'people' <> '[]' or j -> 'days' = '[]' then raise exception 'analytics ignores the dates: %', j; end if;
  -- C adds a guest, reused by name; the guest shows and can go on an event
  g := add_guest(' T Guest ');
  if add_guest('t guest') <> g then raise exception 'guest not reused by name'; end if;
  begin perform add_guest('  '); raise exception 'blank guest added';
  exception when raise_exception then if sqlerrm <> 'Name needed' then raise; end if; end;
  select count(*) into n from people where id = g and guest and name = 'T Guest';
  if n <> 1 then raise exception 'guest not visible'; end if;
  perform start_event(current_date, pl, array[g]);
  select count(*) into n from admin_people();
  if n <> 0 then raise exception 'non-admin reads admin_people'; end if;

  -- D: admin sees everything, reads audit
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'email', 't_d@x.test', 'role', 'authenticated')::text, true);
  perform my_person();
  select count(*) into n from events where id in (ev, ev_b);
  if n <> 2 then raise exception 'admin sees % of 2 events', n; end if;
  select count(*) into n from audit_log where table_name = 'entry_lines';
  if n = 0 then raise exception 'audit empty'; end if;
  update places set name = 'T Renamed' where id = pl;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'admin could not rename a place'; end if;
  begin update places set lat = 0 where id = pl; raise exception 'admin moved a place';
  exception when insufficient_privilege then null; end;

  -- A deletes the entry; audit keeps it
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'email', 't_a@x.test', 'role', 'authenticated')::text, true);
  delete from entries where id = en;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'host could not delete entry'; end if;
  select count(*) into n from audit_log;
  if n <> 0 then raise exception 'non-admin reads audit'; end if;

  -- E signs up; phone keeps last 10 digits
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'email', 't_e@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from my_person();
  if n <> 0 then raise exception 'new user already has a row'; end if;
  select id into pe from sign_up(' E ', '+91 98765 43210');
  -- E is pending: sees nobody and nothing, can't start an event or approve self
  select count(*) into n from people;
  if n <> 0 then raise exception 'pending user sees % people', n; end if;
  j := analytics();
  if (j ->> 'events')::int <> 0 or j -> 'days' <> '[]' then raise exception 'pending user reads analytics'; end if;
  begin perform start_event(current_date, pl, '{}'); raise exception 'pending user started an event';
  exception when raise_exception then if sqlerrm <> 'Not signed up' then raise; end if; end;
  begin perform approve(pe); raise exception 'pending user approved self';
  exception when raise_exception then if sqlerrm not like 'Only admins%' then raise; end if; end;
  select count(*) into n from admin_people();
  if n <> 0 then raise exception 'non-admin reads requests'; end if;
  begin perform add_guest('X'); raise exception 'pending user added a guest';
  exception when raise_exception then if sqlerrm <> 'Not signed up' then raise; end if; end;

  -- F signs up too
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'email', 't_f@x.test', 'role', 'authenticated')::text, true);
  select id into pf from sign_up('F', '5555555555');

  -- C (approved, not admin) can't see or approve requests; others don't see pending people
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'email', 't_c@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from people where id in (pe, pf);
  if n <> 0 then raise exception 'pending people visible'; end if;
  begin perform approve(pe); raise exception 'non-admin approved';
  exception when raise_exception then if sqlerrm not like 'Only admins%' then raise; end if; end;

  -- D sees both requests with phone, approves E, rejects F
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'email', 't_d@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from admin_people() where id in (pe, pf) and not approved and phone is not null;
  if n <> 2 then raise exception 'admin sees % of 2 requests', n; end if;
  select count(*) into n from admin_people() where (id = a and phone = '1111111111' and email = 't_a@x.test' and not guest)
                                                or (id = d and is_admin) or (id = g and guest and phone is null);
  if n <> 3 then raise exception 'admin_people wrong (% of 3)', n; end if;
  perform approve(pe);
  perform reject(pf);
  perform reject(g); -- guests can't be rejected
  perform reject(pe); -- approved people can't be rejected

  -- E is now in
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'email', 't_e@x.test', 'role', 'authenticated')::text, true);
  select count(*) into n from people where id = a;
  if n <> 1 then raise exception 'approved user sees no people'; end if;

  execute 'reset role';
  select count(*) into n from people where id = g;
  if n <> 1 then raise exception 'guest lost'; end if;
  begin update people set user_id = uf where id = g; raise exception 'guest given a Google account';
  exception when check_violation then null; end;
  select count(*) into n from people where id = pf;
  if n <> 0 then raise exception 'rejected request kept'; end if;
  select count(*) into n from people where id = pe and approved;
  if n <> 1 then raise exception 'approved person lost'; end if;
  select phone into t from people where user_id = ue;
  if t <> '9876543210' then raise exception 'phone stored as %', t; end if;
  select photo into t from people where user_id = ue;
  if t is distinct from 'https://lh3.googleusercontent.com/a/e' then raise exception 'photo stored as %', t; end if;
  select count(*) into n from people where user_id = ud and photo is not null;
  if n <> 0 then raise exception 'non-Google photo kept'; end if;
  select count(*) into n from audit_log where action = 'DELETE' and table_name = 'entry_lines' and person_id = a;
  if n <> 1 then raise exception 'cascade delete not audited'; end if;

  -- Per hour leaves out events at 20 or more books per volunteer hour; the totals keep them
  for i in 19..20 loop
    insert into events (date, place_id, host_id, closed_at) values (current_date - 3650, pl, a, now()) returning id into ev;
    insert into event_volunteers (event_id, person_id, hours) values (ev, a, 1);
    insert into entries (event_id) values (ev) returning id into en;
    insert into entry_lines (entry_id, book_id, qty, price) values (en, bk1, i, 2);
  end loop;
  -- An open event's 5 books count in the totals and the days, not in anyone's books or in per hour
  insert into events (date, place_id, host_id) values (current_date - 3650, pl, pe) returning id into ev;
  insert into event_volunteers (event_id, person_id) values (ev, pe), (ev, a);
  insert into entries (event_id) values (ev) returning id into en;
  insert into entry_lines (entry_id, book_id, qty, price) values (en, bk1, 5, 2);
  j := analytics(current_date - 3650, current_date - 3650);
  select count(*) into n from jsonb_array_elements(j -> 'people') x
    where x - 'name' in (jsonb_build_object('id', a, 'h', 2, 'n', 39, 'rh', 1, 'rn', 19), jsonb_build_object('id', pe, 'h', 0, 'n', 0, 'rh', 0, 'rn', 0));
  if n <> 2 or (j ->> 'events')::int <> 3 or j #> '{places,0}' <> jsonb_build_object('id', pl, 'name', j #>> '{places,0,name}', 'n', 44, 'ph', 2, 'vh', 2, 'rn', 19, 'rph', 1, 'rvh', 1)
    then raise exception 'per hour rule, open event: %', j; end if;
  if j -> 'books' <> jsonb_build_array(jsonb_build_object('id', bk1, 'n', 44, 'amt', 88)) then raise exception 'value of books: %', j -> 'books'; end if;
  if not j -> 'days' @> jsonb_build_array(jsonb_build_object('d', current_date - 3650, 'n', 44)) then raise exception 'open event not in the days'; end if;

  raise exception 'ALL TESTS PASSED';
end $$;
