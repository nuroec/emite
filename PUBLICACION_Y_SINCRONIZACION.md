# Guia de Publicacion en npm (OIDC), Espejo en GitHub y Sincronizacion Post-Publicacion

Estado actual:
- Paquete `@emite-ec/sdk` publicado en npm (`https://www.npmjs.com/package/@emite-ec/sdk`) y espejo publico en `https://github.com/nuroec/emite`.
- Configurado **npm Trusted Publishing (OIDC)** en npmjs.com hacia el repositorio `jonavez/facturador-ec`, workflow `.github/workflows/sdk-typescript.yml` y environment `npm` (Node 24, `npm >= 11.5.1`, `id-token: write`, cero tokens estaticos en Secrets ni `.npmrc`).

## 1. Publicacion autonoma via npm Trusted Publishing (OIDC)

1. Asegura que la version SemVer este sincronizada en `sdks/typescript/package.json`, `sdks/typescript/package-lock.json`, `sdks/typescript/src/http.ts` (`SDK_VERSION`) y `sdks/typescript/README.md`, con el commit ya subido a `origin/main`.
2. Crea y empuja el tag exacto coincidente con `package.json`:

```bash
git tag sdk-ts-vX.Y.Z
git push origin sdk-ts-vX.Y.Z
```

3. Espera a que termine el workflow `.github/workflows/sdk-typescript.yml` (`validate` -> `publish` con environment `npm` y `npm publish --access public`).
4. Confirma la publicacion real en el registro y realiza la verificacion Goldfish aislada:

```bash
npm view @emite-ec/sdk version dist-tags repository homepage
mkdir -p /tmp/verify-npm-emite && cd /tmp/verify-npm-emite
npm init -y
npm install @emite-ec/sdk@X.Y.Z
node -e "const { EmiteClient } = require('@emite-ec/sdk'); const webhooks = require('@emite-ec/sdk/webhooks'); const { validarIdentificacionEcuador } = require('@emite-ec/sdk/sri'); const r = validarIdentificacionEcuador('1793212860001'); if (!r.valida || typeof EmiteClient !== 'function' || typeof webhooks.verifyWebhookSignature !== 'function') process.exit(1); console.log('GOLD_NPM_OK', r.tipo);"
rm -rf /tmp/verify-npm-emite
```

## 2. Contingencia manual (solo si GitHub Actions u OIDC no estan disponibles)

Si una incidencia temporal impidiera publicar via tag OIDC:

```bash
cd sdks/typescript
npx --yes npm@latest stage publish --access public
```

Entrega al propietario el comando `npx --yes npm@latest stage approve <STAGE_ID>` y espera su confirmacion antes de anunciar la nueva version.

## 3. Sincronizacion hacia espejo publico en GitHub (`nuroec/emite`)

Para sincronizar el subdirectorio hacia el repositorio publico `https://github.com/nuroec/emite` conservando su historial desde `facturador-ec`:

```bash
git remote add sdk-ts git@github.com:nuroec/emite.git
git subtree push --prefix=sdks/typescript sdk-ts main
```

## 4. Sincronizacion documental post-publicacion (`developers.emite.ec` y `emite.ec`)

Solo despues de confirmar `npm view @emite-ec/sdk version` == `X.Y.Z`:
1. Actualiza snippets, versiones visibles y pruebas en `web/src/pages/public/ApiDocs/components/SharedDocs.jsx`, `web/src/pages/public/ApiDocs/index.jsx`, `web/scripts/prerender.mjs`, `web/public/llms.txt`, `web/public/llms-full.txt` y `web/tests/apiDocsGeo.test.mjs`.
2. Ejecuta `cd web && npm run lint && npm test && npm run build`, haz commit/push y despliega `web` en el VPS segun `.agents/rules/docker-rebuild.md`.
3. Entrega al agente de `emite.ec` el brief actualizado con la version publicada y el enlace `https://www.npmjs.com/package/@emite-ec/sdk`.
