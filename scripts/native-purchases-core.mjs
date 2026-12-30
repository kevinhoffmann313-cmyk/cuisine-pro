// The SDK exclusively handles StoreKit transactions; server validation grants access.
export function createPurchases({sdk, apiKey}) {
  if (!/^appl_[A-Za-z0-9_]+$/.test(apiKey)) throw new Error('Missing iOS SDK key');
  let configured = false, bound = null, packages = {}, busy = false;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  async function bind(user) {
    if (!uuid.test(user)) throw new Error('Authenticated account required');
    if (!configured) {
      await sdk.configure({apiKey, appUserID:user});
      configured = true;
    }
    const identity = await sdk.getAppUserID();
    if (identity.appUserID !== user) await sdk.logIn({appUserID:user});
    if ((await sdk.getAppUserID()).appUserID !== user) throw new Error('Account mismatch');
    if (bound !== user) packages = {};
    bound = user;
  }
  async function exclusive(fn) {
    if (busy) throw new Error('Purchase operation already running');
    busy = true;
    try { return await fn(); } finally { busy = false; }
  }
  return {
    offers(user, allowed) { return exclusive(async () => {
      await bind(user); packages = {};
      const current = (await sdk.getOfferings()).current;
      const result = {};
      for (const [period, duration] of [['annual','P1Y'],['monthly','P1M']]) {
        const pkg = current?.[period], p = pkg?.product;
        if (!p || !allowed.includes(p.identifier) || p.identifier !== (period==='annual'?'cuisinepro_premium':'cuisinepro_premium_monthly') || !p.priceString ||
            (p.subscriptionPeriod && p.subscriptionPeriod !== duration)) continue;
        packages[period] = pkg;
        let trial = false;
        if (p.introPrice?.price === 0 && ['P1W','P7D'].includes(p.introPrice.period) && p.introPrice.cycles === 1) {
          try {
            const eligibility = await sdk.checkTrialOrIntroductoryPriceEligibility({productIdentifiers:[p.identifier]});
            trial = eligibility[p.identifier]?.status === 2;
          } catch { /* Never promise an unverified introductory offer. */ }
        }
        result[period] = {id:p.identifier, price:p.priceString, trial};
      }
      return result;
    }); },
    purchase(user, period) { return exclusive(async () => {
      await bind(user);
      const pkg = packages[period];
      if (!pkg) throw new Error('Offer not loaded for this account');
      return sdk.purchasePackage({aPackage:pkg});
    }); },
    restore(user) { return exclusive(async () => {
      await bind(user); return sdk.restorePurchases();
    }); }
  };
}
