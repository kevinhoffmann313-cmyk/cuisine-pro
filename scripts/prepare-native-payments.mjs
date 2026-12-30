import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
export function patchNativeHTML(html, ui) {
  const once = (needle, replacement) => {
    if (html.split(needle).length !== 2) throw new Error('iOS payment integration anchor changed: '+needle.slice(0,70));
    html = html.replace(needle, () => replacement);
  };
  once('<script>\n', '<script src="./native-purchases.js"></script>\n<script>\n'+ui+'\n');
  const premiumAt = html.indexOf('function premium(){');
  if (premiumAt < 0) throw new Error('Premium function not found');
  const start = html.indexOf('<section class="premium-price-card">\n', premiumAt);
  const end = html.indexOf('<div class="premium-back">',start);
  if (start<0 || end<start) throw new Error('Premium cards not found');
  html = html.slice(0,start)+'${nativeSubscriptionCards(active)}\n '+html.slice(end);
  once("async function refreshPremiumEntitlement(){premiumEntitlement=false;premiumEntitlementChecked=false;premiumEntitlementMessage='';if(!supabaseClient||!cloudUser){premiumEntitlementChecked=true;return false}try{const {data:sessionData,error:sessionError}=await supabaseClient.auth.getSession();if(sessionError||!sessionData.session){premiumEntitlementChecked=true;return false}const {data,error}=await supabaseClient.from('cuisine_pro_entitlements').select('tier,status,expires_at').eq('user_id',cloudUser.id).maybeSingle();if(error){premiumEntitlementMessage='Les droits Premium ne sont pas encore configurés côté serveur.';console.warn('Premium entitlement lookup failed',error);premiumEntitlementChecked=true;return false}const active=data&&data.tier==='premium'&&data.status==='active'&&(!data.expires_at||new Date(data.expires_at)>new Date());premiumEntitlement=Boolean(active);premiumEntitlementChecked=true;return premiumEntitlement}catch(e){console.warn('Premium entitlement unavailable',e);premiumEntitlementMessage='Impossible de vérifier l’abonnement. Les fonctions Premium restent verrouillées.';premiumEntitlementChecked=true;return false}}", "let nativeEntitlementUser=null,nativeEntitlementExpires=null,nativeRefreshVersion=0;\nasync function refreshPremiumEntitlement(){\n  const user=cloudUser?.id, version=++nativeRefreshVersion;\n  if(nativeEntitlementUser!==user){premiumEntitlement=false;nativeEntitlementExpires=null;}\n  nativeEntitlementUser=user;premiumEntitlementChecked=false;premiumEntitlementMessage='';\n  if(!supabaseClient||!user){premiumEntitlement=false;premiumEntitlementChecked=true;return false;}\n  try{\n    const {data:sessionData,error:sessionError}=await supabaseClient.auth.getSession();\n    if(sessionError||sessionData.session?.user?.id!==user)throw new Error('Session unavailable');\n    const {data,error}=await supabaseClient.from('cuisine_pro_entitlements').select('tier,status,expires_at,provider').eq('user_id',user).maybeSingle();\n    if(version!==nativeRefreshVersion||cloudUser?.id!==user)return false;\n    if(error)throw error;\n    const expires=data?.expires_at?Date.parse(data.expires_at):null;\n    const active=data?.tier==='premium'&&data?.status==='active'&&\n      (data.provider==='admin'&&expires===null || Number.isFinite(expires)&&expires>Date.now());\n    premiumEntitlement=Boolean(active);nativeEntitlementExpires=expires;\n    premiumEntitlementChecked=true;return premiumEntitlement;\n  }catch{\n    if(version===nativeRefreshVersion&&cloudUser?.id===user){premiumEntitlementChecked=true;premiumEntitlementMessage='Impossible de vérifier l’abonnement.';}\n    return false;\n  }\n}");
  once("function isPremium(){return isCreatorAccount()||premiumEntitlement===true}","function isPremium(){return isCreatorAccount()||(premiumEntitlement===true&&nativeEntitlementUser===cloudUser?.id&&(nativeEntitlementExpires===null||nativeEntitlementExpires>Date.now()))}");
  once("refreshPremiumEntitlement().then(()=>{updateStatus();render()});","setTimeout(()=>{refreshPremiumEntitlement().then(()=>{updateStatus();render()})},0);");
  const oldGo = "function go(p){page=p;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));render()}";
  once(oldGo,oldGo.slice(0,-1)+";if(p==='premium')void loadNativeOffers()}");
  const action = 'const a=b.dataset.action,id=b.dataset.id;';
  once(action, action+"if(a==='native-purchase')return void nativePurchaseAction('purchase',b.dataset.period);if(a==='native-restore')return void nativePurchaseAction('restore');if(a==='native-retry')return void loadNativeOffers();if(a==='native-login')return go('settings');");
  once("cloudUser=session?.user||null;if(event==='PASSWORD_RECOVERY')", "cloudUser=session?.user||null;if(nativeOffersState.user!==cloudUser?.id){nativeOffersState={user:null,offers:{},busy:false,ready:false,message:''};setTimeout(()=>{if(page==='premium')void loadNativeOffers();else void syncNativeOnResume(true)},0)}if(event==='PASSWORD_RECOVERY')");
  once("render();restoreCloudSession();remindBackup();","render();restoreCloudSession().then(()=>{void syncNativeOnResume(true)});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void syncNativeOnResume()});remindBackup();");
  once("Deux formules au choix : 3,99 € / mois ou 39,99 € / an. Résiliation possible à tout moment depuis les réglages de votre compte Apple.","Découvrez les offres et tarifs disponibles sur l’App Store. Résiliation depuis les réglages de votre compte Apple.");
  once("Deux formules Premium : <strong>3,99 € / mois</strong> ou <strong>39,99 € / an</strong>, selon l’offre choisie.","Découvrez les abonnements Premium disponibles sur l’App Store.");
  once("if('serviceWorker' in navigator && location.protocol!=='file:')","if(false && 'serviceWorker' in navigator && location.protocol!=='file:')");
  return html;
}
export async function prepareNativePayments(root, out, apiKey) {
  if (!/^appl_[A-Za-z0-9_]+$/.test(apiKey)) throw new Error('Configure REVENUECAT_IOS_PUBLIC_KEY before building for iOS.');
  const {build} = await import('esbuild');
  await build({entryPoints:[resolve(root,'scripts/native-purchases-entry.mjs')],bundle:true,format:'iife',platform:'browser',target:'safari17',outfile:resolve(out,'native-purchases.js'),define:{__CUISINE_PRO_RC_IOS_KEY__:JSON.stringify(apiKey)}});
  const htmlPath=resolve(out,'index.html');
  await writeFile(htmlPath,patchNativeHTML(await readFile(htmlPath,'utf8'),await readFile(resolve(root,'scripts/native-purchases-ui.js'),'utf8')));
}
