# SuperMarket U Tycoon 3D — v26 (Vite + TypeScript + Capacitor)

Jeu mobile Android & PWA de gestion de supermarché en vue isométrique 3D avec architecture modulaire TypeScript stricte, liste virtualisée 60 FPS (1 200 articles), 21 employés, 73 sprites 3D WebP et collisions A*.

## Installation & Développement local

```bash
npm install
npm run assets:fetch      # Télécharge les 48 planches produits dans public/assets/articles/
npm run assets:slice      # Découpe les 1 200 vignettes WebP dans public/assets/items/
npm run dev               # Serveur local avec HMR sur http://localhost:8080
```

## Vérification, Tests & Build

```bash
npm run typecheck         # Vérification stricte TypeScript (tsc --noEmit)
npm run test              # Tests unitaires Vitest (État, Simulation, Pathfinding)
npm run build             # Compilation production vers www/
npx cap sync android      # Synchronisation Capacitor Android
```

## Compilation APK automatique (GitHub Actions)

Le workflow `.github/workflows/build-apk.yml` s'exécute automatiquement à chaque push sur `main` :
1. Découpe les 1 200 vignettes WebP.
2. Lance `npm run typecheck` et `npm run test`.
3. Compile le bundle Vite dans `www/`.
4. Génère l'APK Debug numéroté (`SuperMarketU-Tycoon-v26-buildX.apk`) dans les **Artifacts**.
5. Si les secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` et `KEY_PASSWORD` sont configurés, publie également l'APK Release signé.

## Éditeurs inclus

* `public/editeur_carte_super_u_v25.html`
* `public/editeur_employes_super_u_v23.html`
