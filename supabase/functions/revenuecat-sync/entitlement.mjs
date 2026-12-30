export const PRODUCTS = Object.freeze(['cuisinepro_premium','cuisinepro_premium_monthly']);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Only the authenticated RevenueCat REST API response is accepted as evidence.
export function readEntitlement(data, user, entitlementId, now = Date.now()) {
  const sub = data?.subscriber;
  const observed = data?.request_date_ms;
  if (!sub || !Number.isFinite(observed) || observed > now+300000 || observed < now-600000 ||
      !sub.entitlements || !sub.subscriptions) throw new Error('Invalid RevenueCat response');
  const inactive = {product:null, expiration:null, checkedAt:new Date(observed).toISOString()};
  if (UUID.test(sub.original_app_user_id || '') && sub.original_app_user_id !== user) return inactive;
  const entitlement = sub.entitlements[entitlementId];
  const product = entitlement?.product_identifier;
  if (!PRODUCTS.includes(product)) return inactive;
  const subscription = sub.subscriptions[product];
  if (!subscription || subscription.store !== 'app_store' || subscription.refunded_at) return inactive;
  const exp = Date.parse(entitlement.expires_date || '');
  const subExp = Date.parse(subscription.expires_date || '');
  // A finite expiry, current Apple subscription and verified entitlement are required.
  if (!Number.isFinite(exp) || !Number.isFinite(subExp)) return inactive;
  const grace = Date.parse(subscription.grace_period_expires_date || '');
  const end = Math.max(Math.min(exp,subExp), Number.isFinite(grace)?grace:0);
  if (end <= now) return inactive;
  return {...inactive, product, expiration:new Date(end).toISOString()};
}
export function eventUsers(event) {
  return [...new Set([event?.app_user_id,event?.original_app_user_id,
    ...(Array.isArray(event?.aliases)?event.aliases:[]),
    ...(Array.isArray(event?.transferred_from)?event.transferred_from:[]),
    ...(Array.isArray(event?.transferred_to)?event.transferred_to:[])
  ].filter(id=> typeof id==='string' && UUID.test(id)))];
}
