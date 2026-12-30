import { Capacitor } from '@capacitor/core';
import { Purchases } from '@revenuecat/purchases-capacitor';
import { createPurchases } from './native-purchases-core.mjs';
if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
  window.CuisineProPurchases = createPurchases({sdk:Purchases, apiKey:__CUISINE_PRO_RC_IOS_KEY__});
}
