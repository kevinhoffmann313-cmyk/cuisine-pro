// Included in the generated iOS HTML only; the web and Android copies are unchanged.
let nativeOffersState = {user:null, offers:{}, busy:false, ready:false, message:''};
const nativePayments = () => window.CuisineProPurchases;
function nativeRerender() { if (page === 'premium') render(); }
async function syncNativeEntitlement(user) {
  if (!user || cloudUser?.id !== user || !supabaseClient) throw new Error('Account changed');
  const {data:sessionData,error:sessionError} = await supabaseClient.auth.getSession();
  if (sessionError || sessionData.session?.user?.id !== user) throw new Error('Session unavailable');
  const {data,error} = await supabaseClient.functions.invoke('revenuecat-sync', {
    headers:{Authorization:'Bearer '+sessionData.session.access_token}, body:{}
  });
  if (error || !data?.ok || !Array.isArray(data.products) || cloudUser?.id !== user) throw new Error('Verification unavailable');
  await refreshPremiumEntitlement();
  if (cloudUser?.id !== user) throw new Error('Account changed');
  return data;
}
async function loadNativeOffers() {
  const user = cloudUser?.id;
  if (nativeOffersState.busy) return;
  const state = {user, offers:{}, busy:!!user, ready:false, message:''};
  nativeOffersState = state;
  nativeRerender();
  if (!user) return;
  try {
    if (!nativePayments()) throw new Error('Store unavailable');
    const server = await syncNativeEntitlement(user);
    if (cloudUser?.id !== user) return;
    state.offers = await nativePayments().offers(user,server.products);
    state.ready = true;
    if (!Object.keys(state.offers).length) state.message = 'Aucune offre disponible pour le moment.';
  } catch {
    state.message = 'Impossible de charger les abonnements Apple. Réessayez dans quelques instants.';
  } finally {
    state.busy = false;
    if (nativeOffersState === state) nativeRerender();
  }
}
async function nativePurchaseAction(action, period) {
  const user = cloudUser?.id, state = nativeOffersState;
  if (!user || state.user !== user || state.busy || !nativePayments() || (action === 'purchase' && !state.ready)) return;
  if (action === 'purchase' && (isPremium() || !state.offers[period])) return;
  state.busy = true; state.message = ''; nativeRerender();
  let transactionReturned = false;
  try {
    const preflight = await syncNativeEntitlement(user);
    if (cloudUser?.id !== user) return;
    if (action === 'purchase') {
      if (isPremium() || !preflight.products.includes(state.offers[period].id)) {
        state.message = 'Cette offre n’est plus disponible ou votre accès est déjà actif.'; return;
      }
      await nativePayments().purchase(user,period);
    } else await nativePayments().restore(user);
    transactionReturned = true;
    if (cloudUser?.id !== user) return;
    await syncNativeEntitlement(user);
    state.message = isPremium() ? 'Votre accès Premium est actif.' : 'Aucun abonnement actif confirmé pour ce compte. Si un achat vient d’être effectué, utilisez Restaurer les achats après quelques instants.';
    if (!isPremium() && action === 'purchase') state.ready = false;
  } catch (error) {
    const code = String(error?.code ?? error?.errorCode ?? '');
    if (transactionReturned) {
      state.message = 'Transaction terminée, vérification en attente. Ne payez pas une seconde fois : réessayez puis restaurez vos achats.';
      state.ready = false;
    } else if (error?.userCancelled || code === '1') state.message = 'Achat annulé.';
    else if (code === '20') {
      state.message = 'Achat en attente de confirmation Apple. Ne payez pas une seconde fois.';
      state.ready = false;
    } else state.message = 'Impossible de terminer l’opération. Vérifiez votre compte Apple et réessayez.';
  } finally {
    state.busy = false; if (nativeOffersState === state) nativeRerender();
  }
}
function nativeSubscriptionCards(active) {
  const state = nativeOffersState, same = state.user === cloudUser?.id;
  if (!cloudUser) return '<section class="premium-price-card"><p>Connectez-vous à votre compte Cuisine Pro pour acheter ou restaurer votre abonnement.</p><button class="premium-cta" data-action="native-login">Se connecter</button></section>';
  const cards = [['annual','ANNUEL','an'],['monthly','MENSUEL','mois']].map(([key,label,unit]) => {
    const offer = same && state.offers[key];
    if (!offer) return '';
    const price = esc(offer.price);
    const trial = offer.trial ? '<strong>7 jours d’essai gratuit, si éligible.</strong> Puis '+price+' / '+unit+'. ' : '';
    return '<section class="premium-price-card"><span class="premium-price-label">ABONNEMENT '+label+'</span>'+
      '<div class="premium-price">'+price+' <span>/ '+unit+'</span></div>'+
      '<p class="premium-renewal">'+trial+'Abonnement à renouvellement automatique : '+price+' par '+unit+'. Annulez au moins 24 heures avant la fin de la période depuis les réglages de votre compte Apple.</p>'+
      '<button class="premium-cta" data-action="native-purchase" data-period="'+key+'" '+(active||state.busy||!state.ready?'disabled':'')+'>'+(active?'Votre accès Premium est actif':offer.trial?'Commencer l’essai gratuit':'S’abonner')+'</button></section>';
  }).join('');
  return cards+'<section class="premium-price-card">'+
    (same&&state.busy?'<p role="status">Communication avec Apple…</p>':'')+
    (active?'<p role="status">Votre accès Premium est actif.</p>':'')+
    (same&&state.message?'<p role="status">'+esc(state.message)+'</p>':'')+
    (!cards&&!state.busy&&!state.message?'<p>Chargement des offres Apple…</p>':'')+
    '<div class="actions"><button class="btn" data-action="native-retry" '+(state.busy?'disabled':'')+'>Actualiser les offres</button>'+
    '<button class="btn" data-action="native-restore" '+(!same||state.busy?'disabled':'')+'>Restaurer les achats</button></div>'+
    '<p class="premium-footnote"><a href="./confidentialite.html">Politique de confidentialité</a> · <a href="./conditions.html">Conditions d’utilisation</a> · <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">Contrat de licence Apple</a></p></section>';
}
let nativeSyncInFlight = false, nativeLastSync = 0;
async function syncNativeOnResume(force = false) {
  const user = cloudUser?.id;
  if (!user || !nativePayments() || nativeSyncInFlight || (!force && Date.now()-nativeLastSync<60000)) return;
  nativeSyncInFlight = true; nativeLastSync = Date.now();
  try {
    await syncNativeEntitlement(user);
    if (cloudUser?.id === user && page === 'premium') nativeRerender();
  } catch { /* Existing server entitlement remains the authority. */ }
  finally { nativeSyncInFlight = false; }
}
