import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createPurchases } from './native-purchases-core.mjs';
import { patchNativeHTML } from './prepare-native-payments.mjs';
import { readEntitlement, PRODUCTS, eventUsers } from '../supabase/functions/revenuecat-sync/entitlement.mjs';
const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222';
function mock() {
  let id='', purchases=0, restores=0;
  return {sdk:{
    async configure(o){id=o.appUserID},async getAppUserID(){return {appUserID:id}},
    async logIn(o){id=o.appUserID},
    async getOfferings(){return {current:{
      annual:{product:{identifier:PRODUCTS[0],priceString:'34,99 $',subscriptionPeriod:'P1Y'}},
      monthly:{product:{identifier:PRODUCTS[1],priceString:'3,99 €',subscriptionPeriod:'P1M',introPrice:{price:0,period:'P1W',cycles:1}}}
    }}},
    async checkTrialOrIntroductoryPriceEligibility(){return {[PRODUCTS[1]]:{status:2}}},
    async purchasePackage({aPackage}){purchases++;return aPackage.product.identifier},
    async restorePurchases(){restores++}
  }, counts:()=>[purchases,restores]};
}
test('exact product mapping and localized price', async()=>{
  const m=mock(), c=createPurchases({sdk:m.sdk,apiKey:'appl_mock'});
  const o=await c.offers(a,PRODUCTS);
  assert.equal(o.annual.id,PRODUCTS[0]);assert.equal(o.annual.price,'34,99 $');
  assert.equal(o.monthly.id,PRODUCTS[1]);assert.equal(o.monthly.trial,true);
  assert.equal(await c.purchase(a,'annual'),PRODUCTS[0]);
  await c.restore(a);assert.deepEqual(m.counts(),[1,1]);
});
test('account switch invalidates old packages and missing products cannot be charged',async()=>{
  const m=mock(), c=createPurchases({sdk:m.sdk,apiKey:'appl_mock'});
  await c.offers(a,PRODUCTS);
  await assert.rejects(c.purchase(b,'annual'));
  const o=await c.offers(b,[PRODUCTS[0]]);
  assert.equal(o.monthly,undefined);await assert.rejects(c.purchase(b,'monthly'));
  assert.deepEqual(m.counts(),[0,0]);
});
test('missing SDK key and invalid identity fail closed',async()=>{
  const m=mock();assert.throws(()=>createPurchases({sdk:m.sdk,apiKey:''}));
  const c=createPurchases({sdk:m.sdk,apiKey:'appl_mock'});
  await assert.rejects(c.offers('not-a-user',PRODUCTS));assert.deepEqual(m.counts(),[0,0]);
});
test('cancelled purchase never grants access',async()=>{
  const m=mock();m.sdk.purchasePackage=async()=>{throw {code:'1',userCancelled:true}};
  const c=createPurchases({sdk:m.sdk,apiKey:'appl_mock'});
  await c.offers(a,PRODUCTS);await assert.rejects(c.purchase(a,'annual'));
});
const now=Date.now(),iso=t=>new Date(t).toISOString();
const response=(product=PRODUCTS[0], expiration=now+86400000)=>{
  const end=iso(expiration);
  return {request_date_ms:now,subscriber:{original_app_user_id:a,
    entitlements:{premium:{product_identifier:product,expires_date:end}},
    subscriptions:{[product]:{store:'app_store',expires_date:end}}}};
};
test('only verified, unexpired Apple entitlement grants Premium',()=>{
  assert.equal(readEntitlement(response(),a,'premium',now).product,PRODUCTS[0]);
  assert.equal(readEntitlement(response(PRODUCTS[1]),a,'premium',now).product,PRODUCTS[1]);
  assert.equal(readEntitlement(response('unrelated'),a,'premium',now).product,null);
  assert.equal(readEntitlement(response(PRODUCTS[0],now-1),a,'premium',now).product,null);
  assert.equal(readEntitlement(response(),b,'premium',now).product,null);
  assert.equal(readEntitlement(response(),a,'different',now).product,null);
  const refunded=response();refunded.subscriber.subscriptions[PRODUCTS[0]].refunded_at=iso(now);
  assert.equal(readEntitlement(refunded,a,'premium',now).product,null);
  const android=response();android.subscriber.subscriptions[PRODUCTS[0]].store='play_store';
  assert.equal(readEntitlement(android,a,'premium',now).product,null);
  assert.throws(()=>readEntitlement({},a,'premium',now));
});
test('webhook only extracts valid unique user identifiers',()=>{
  assert.deepEqual(eventUsers({app_user_id:a,aliases:[a,'anonymous'],transferred_to:[b]}),[a,b]);
});
test('generated native HTML syntax, stable root and safeguards',async()=>{
  const original=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const ui=await readFile(new URL('./native-purchases-ui.js',import.meta.url),'utf8');
  const html=patchNativeHTML(original,ui);
  assert.ok(html.includes('native-purchases.js'));assert.ok(html.includes('Restaurer les achats'));
  assert.ok(html.includes('revenuecat-sync'));assert.ok(!html.includes('achat via l’App Store bientôt disponible'));
  assert.ok(original.includes('achat via l’App Store bientôt disponible'));
  for(const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(!/\bsrc\s*=/.test(attrs)&&body.trim())new vm.Script(body);
  }
  assert.throws(()=>patchNativeHTML(original.replace('function premium(){','function other(){'),ui));
});
