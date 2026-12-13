# Historial de Cambios (`@emite-ec/sdk`)

Todos los cambios relevantes del SDK oficial de TypeScript/JavaScript para la API B2B de EMITE se documentan aqui siguiendo SemVer.

## [1.2.0] - 2026-12-13
### Agregado
- Campos opcionales `enviar_whatsapp` (`null` mantiene el envio automatico, `false` no envia, `true` aplica las mismas reglas) y `whatsapp_telefono` en los 6 payloads de emision.
- Campos opcionales `whatsapp_estado` y `whatsapp_motivo` en `ComprobanteResponse` (emision y `comprobantes.obtener`).
- Metodo `emite.comprobantes.enviarWhatsapp(idOClave, options?)` (`POST /api/v1/b2b/comprobantes/{id}/enviar-whatsapp`) y tipo `EnviarWhatsAppResponse`.
- Bloque opcional `whatsapp` (`CuentaWhatsApp`: `disponible`, `modo`, `cupo_restante`) en `CuentaResponse`.
- Contrato OpenAPI 3.1 sincronizado (23 paths). Cambios 100% aditivos: ningun bloqueo de WhatsApp impide la emision ante el SRI.

## [1.1.0] - 2026-12-10
### Agregado
- Nuevo recurso `emite.consultas.identificacion(numero, options?)` (`GET /api/v1/b2b/consultas/identificacion/{numero}`) para consultar RUC (13 digitos, SRI + Supercias en sociedades `'9'`) o cedula (10 digitos, `cobertura_parcial: true`) con minimizacion LOPDP y cache Redis de 24h.
- Tipo exportado `ConsultaIdentificacionResponse` y clase `ConsultasResource` sincronizados con el contrato OpenAPI 3.1 (22 paths, 29 operaciones).

## [1.0.2] - 2026-12-10
### Cambiado
- Agregado `CHANGELOG.md` en el paquete publicado (`files` en `package.json`).
- Configurada la publicacion autonoma del paquete mediante **npm Trusted Publishing (OIDC)** desde `.github/workflows/sdk-typescript.yml` (`environment: npm`).

### Corregido
- Fallback a `node:crypto` `webcrypto.subtle` en `verifyWebhookSignatureAsync` cuando `globalThis.crypto.subtle` no esta expuesto globalmente (compatibilidad Node.js 18).

## [1.0.1] - 2026-12-10
### Corregido
- Soporte explicito en `validarIdentificacionEcuador` para RUCs societarios modernos S.A.S. fuera del algoritmo Modulo 11 legado (por ejemplo `1793212860001`), exponiendo `modulo11LegadoValido`.
- Mantenida la validacion estricta Modulo 10 en cedulas (10 digitos) y RUC de persona natural (tercer digito `0-5`).

## [1.0.0] - 2026-12-10
### Agregado
- Lanzamiento inicial con cero dependencias de runtime (`fetch` estandar), empaquetado dual ESM + CJS y tipos TypeScript derivados de OpenAPI 3.1 (21 paths, 28 operaciones HTTP).
- Emision de los 6 comprobantes SRI (`01, 03, 04, 05, 06, 07`), descarga de XML/RIDE (`a4`, `80mm`, `58mm`), `Idempotency-Key` automatica y regla anti-duplicados.
- Submodulos `@emite-ec/sdk/webhooks` (verificacion HMAC-SHA256 V2 anti-replay y V1 opt-in) y `@emite-ec/sdk/sri` (`validarClaveAcceso`, `parsearClaveAcceso`, `validarIdentificacionEcuador`, `redondearSri`).
