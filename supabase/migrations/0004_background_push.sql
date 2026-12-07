-- Device bindings are managed only through the authenticated SIGMA API.
-- A user cannot claim another user's device through direct PostgREST writes.
revoke insert, update, delete on public.push_subscriptions from anon, authenticated;

create table if not exists public.push_deliveries (
  id text primary key,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  status text not null check (status in ('sending', 'sent', 'failed')),
  lease_until timestamptz not null,
  attempts integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from anon, authenticated;

-- Atomic lease + deduplication across overlapping Vercel invocations.
create or replace function public.claim_sigma_push_delivery(p_id text, p_subscription_id uuid, p_user_id text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare claimed text;
begin
  if not exists (select 1 from public.push_subscriptions where id = p_subscription_id and user_id = p_user_id) then return false; end if;
  insert into public.push_deliveries (id, subscription_id, user_id, status, lease_until)
    values (p_id, p_subscription_id, p_user_id, 'sending', now() + interval '90 seconds')
  on conflict (id) do update set
    status = 'sending', lease_until = now() + interval '90 seconds',
    attempts = push_deliveries.attempts + 1, updated_at = now()
    where push_deliveries.status <> 'sent'
      and push_deliveries.lease_until < now() and push_deliveries.attempts < 5
  returning id into claimed;
  return claimed is not null;
end;
$$;
revoke all on function public.claim_sigma_push_delivery(text, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_sigma_push_delivery(text, uuid, text) to service_role;
create index if not exists idx_push_delivery_cleanup on public.push_deliveries(updated_at);
