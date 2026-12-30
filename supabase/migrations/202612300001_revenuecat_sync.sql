-- RevenueCat server-only entitlement synchronization. Run after the original entitlement migration.
alter table public.cuisine_pro_entitlements add column if not exists revenuecat_checked_at timestamptz;
create or replace function public.apply_revenuecat_entitlement(
  p_user_id uuid, p_product text, p_expiration timestamptz, p_checked_at timestamptz
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_checked_at is null or p_checked_at > now() + interval '5 minutes' then
    raise exception 'Invalid RevenueCat response timestamp';
  end if;
  if p_product is not null and p_product not in ('cuisinepro_premium','cuisinepro_premium_monthly') then
    raise exception 'Unknown Apple product';
  end if;
  if (p_product is null) <> (p_expiration is null) then
    raise exception 'Invalid entitlement';
  end if;
  insert into public.cuisine_pro_entitlements
    (user_id,tier,status,provider,product_id,expires_at,revenuecat_checked_at,updated_at)
  values (
    p_user_id,
    case when p_product is not null and p_expiration > now() then 'premium' else 'free' end,
    case when p_product is not null and p_expiration > now() then 'active' else 'inactive' end,
    'apple',p_product,p_expiration,p_checked_at,now()
  )
  on conflict (user_id) do update set
    tier=excluded.tier,status=excluded.status,provider=excluded.provider,
    product_id=excluded.product_id,expires_at=excluded.expires_at,
    revenuecat_checked_at=excluded.revenuecat_checked_at,updated_at=now()
  where (public.cuisine_pro_entitlements.provider is null or public.cuisine_pro_entitlements.provider='apple')
    and (public.cuisine_pro_entitlements.revenuecat_checked_at is null or
      public.cuisine_pro_entitlements.revenuecat_checked_at <= excluded.revenuecat_checked_at);
end;
$$;
revoke all on function public.apply_revenuecat_entitlement(uuid,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.apply_revenuecat_entitlement(uuid,text,timestamptz,timestamptz) to service_role;
