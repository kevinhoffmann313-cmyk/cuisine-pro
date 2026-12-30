# Cuisine Pro — Activation des achats iOS (build 3)
Les identifiants constatés dans App Store Connect sont `cuisinepro_premium` (1 an) et `cuisinepro_premium_monthly` (1 mois). Le code iOS ne permet que ces deux abonnements. Le site Web et la version Android ne changent pas.

## 1. RevenueCat (projet existant)
- Vérifier que l'application iOS correspond au Bundle ID réellement utilisé dans Capacitor et App Store Connect.
- Dans Product catalog > Products, importer les deux produits Apple exacts. Vérifier la connexion App Store / clés App Store Connect dans RevenueCat.
- Associer les deux produits au même entitlement (par exemple `premium`, mais utiliser l'identifiant réel) et à l'offre courante : package Annual puis Monthly. Ne pas créer de produits Apple en double.
- Vérifier la politique de restauration : garder l'abonnement sur son compte Cuisine Pro d'origine pour éviter un double accès sur deux comptes. Les comptes de test doivent être distincts du compte créateur.
- Relever la clé SDK publique iOS `appl_...` (pas une clé Test Store).

## 2. Supabase (projet existant)
- Appliquer d'abord la migration d'origine `supabase/migrations/202610270001_cuisine_pro_entitlements.sql` si la table n'existe pas. Puis exécuter `supabase/migrations/202612300001_revenuecat_sync.sql` dans SQL Editor.
- Déployer la fonction `revenuecat-sync` avec ses deux fichiers (`index.ts`, `entitlement.mjs`) et la configuration JWT du dépôt ; le code vérifie lui-même les JWT Supabase ou le secret webhook. CLI : `supabase functions deploy revenuecat-sync --no-verify-jwt`.
- Dans Edge Functions > Secrets, définir `REVENUECAT_SECRET_KEY` (clé secrète RevenueCat v1 autorisée pour la lecture des abonnés), `REVENUECAT_ENTITLEMENT_ID` (identifiant exact) et `REVENUECAT_WEBHOOK_SECRET` (secret aléatoire, 32 caractères minimum). Ne jamais mettre ces secrets dans GitHub, le code client ou un message.
- Dans RevenueCat > Integrations > Webhooks, utiliser l'URL de cette fonction Supabase et le header Authorization `Bearer <secret aléatoire>`. Autoriser les événements de test et production ; tester la réponse et les mises à jour. La fonction authentifie le webhook puis relit l'état réel du client via RevenueCat.
- Contrôler le retour HTTP 200 pour un compte authentifié et 401 sans identité. Les droits restent protégés par RLS ; l'API client n'écrit pas dans la table.

## 3. GitHub (aucun lancement automatique de TestFlight)
La clé SDK publique iOS fournie dans RevenueCat est configurée dans le workflow TestFlight. Elle est destinée à être intégrée à l’application cliente ; ce n’est pas une clé secrète REST. Pour la remplacer sans modifier le code, définir `REVENUECAT_IOS_PUBLIC_KEY` dans Settings > Secrets and variables > Actions > Variables. Les clés secrètes serveur restent exclusivement dans Supabase.

## 4. App Store Connect et test
- Vérifier l'état des deux abonnements. Si les deux donnent les mêmes fonctionnalités, les configurer au même niveau de service. Soumettre les deux ensemble avec la nouvelle version, si le mensuel n'a pas encore été inclus.
- Vérifier les prix et les offres d'introduction configurés chez Apple. Le prix localisé provient de StoreKit et non du montant fixe dans l'ancienne page.
- Générer le build TestFlight uniquement après validation des étapes précédentes. Tester avec un compte Cuisine Pro normal sur iPhone et iPad : ouverture Paramètres > Découvrir Premium, affichage des deux tarifs, achat sandbox, activation, restauration, annulation et expiration. Tester également une déconnexion puis une connexion avec un autre compte.
- Ne pas soumettre à Apple tant que l'achat et la restauration n'ont pas réellement fonctionné dans TestFlight. Fournir à l'équipe d'examen un compte de test et les étapes exactes vers l'écran Premium.
