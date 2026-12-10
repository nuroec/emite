# Guia de Publicacion en npm, Espejo en GitHub y Sincronizacion Post-Publicacion

Estado actual verificado en este entorno:
- Paquete `@emite-ec/sdk` compilado, verificado y empaquetable localmente en `sdks/typescript/`.
- Sesion `npm whoami` no autenticada en esta maquina (`ENEEDAUTH`) y `@emite-ec/sdk` aun no existe en npmjs.org (`404`).
- Conforme a la regla de veracidad tecnica, ni `developers.emite.ec`, ni `llms.txt`, ni `emite.ec` mencionan todavia que `@emite-ec/sdk` este disponible en npm.

## 1. Publicacion manual en npm (3 pasos exactos)

1. Crea la organizacion **`emite-ec`** en https://www.npmjs.com/org/create (plan gratuito ilimitado para paquetes publicos).
2. Inicia sesion y publica desde `sdks/typescript/`:

```bash
cd sdks/typescript
npm login
npm publish --access public
```

3. Verifica que quedo publicado globalmente:

```bash
npm view @emite-ec/sdk version dist-tags repository homepage
```

Opcional para publicaciones automaticas futuras desde GitHub Actions:
- Configura `NPM_TOKEN` (Automation Token) en Settings -> Secrets -> Actions del repositorio.
- Etiqueta y sube `git tag sdk-ts-v1.0.0 && git push origin sdk-ts-v1.0.0`.

## 2. Sincronizacion hacia espejo publico en GitHub (`emite-ec/emite-sdk-js`)

Cuando crees el repositorio publico vacio `https://github.com/emite-ec/emite-sdk-js`, puedes publicar el subdirectorio conservando su historial desde `facturador-ec`:

```bash
git remote add sdk-ts git@github.com:emite-ec/emite-sdk-js.git
git subtree push --prefix=sdks/typescript sdk-ts main
```

## 3. Cambios listos para activar en `developers.emite.ec` inmediatamente despues de `npm view @emite-ec/sdk`

1. En `web/src/pages/public/ApiDocs/components/SharedDocs.jsx`, actualizar `genTypeScript(...)` para usar `import { EmiteClient } from '@emite-ec/sdk';` (reemplazando `fetch(...)` crudo) una vez que `npm install @emite-ec/sdk` resuelva en npmjs.org.
2. En `web/src/pages/public/ApiDocs/index.jsx` (`IntroContent`) y `web/scripts/prerender.mjs` (`generarLlmsTxt`), agregar:
   - `SDK Oficial TypeScript/JS (npm): npm install @emite-ec/sdk -> https://www.npmjs.com/package/@emite-ec/sdk`
   - `Codigo fuente SDK (MIT): https://github.com/emite-ec/emite-sdk-js`
3. Ejecutar `cd web && npm run lint && npm test && npm run build`, hacer commit/push y desplegar `web` en el VPS.
4. Entregar al agente de `emite.ec` el enlace `https://www.npmjs.com/package/@emite-ec/sdk` para sumarlo al bloque "Para Desarrolladores" y al Schema.org JSON-LD.
