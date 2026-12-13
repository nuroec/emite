# @emite-ec/sdk

SDK oficial en TypeScript y JavaScript para la API B2B de Facturacion Electronica SRI Ecuador de **[EMITE.EC](https://emite.ec/)** (operado por **NURO S.A.S.**, RUC `1793212860001`, Establecimiento `002`).

- Cero dependencias de runtime (`"dependencies": {}`), basado en `fetch` estandar.
- Empaquetado dual **ESM + CJS** con declaraciones TypeScript estrictas derivadas de OpenAPI 3.1.
- Compatible con **Node.js 18+**, **Bun**, **Deno**, **Next.js** y **Cloudflare Workers**.
- Cumplimiento tributario SRI Ecuador 2026: **Ficha Tecnica v2.34**, transmision en tiempo real por defecto (**Resolucion NAC-DGERCGC25-00000017**) e inyeccion automatica del RUC del proveedor SFE en `infoAdicional` (**Resolucion NAC-DGERCGC26-00000027**).

## Instalacion

```bash
npm install @emite-ec/sdk
```

## Inicio rapido en 30 segundos (Sandbox SRI)

El modo `ambiente: 1` emite en el ambiente gratuito e ilimitado de Pruebas del SRI sin necesidad de cambiar de URL ni usar otra cuenta. Ademas, la emision en EMITE es **JSON stateless**: no necesitas crear clientes ni productos antes de emitir.

```ts
import { writeFileSync } from 'node:fs';
import { EmiteClient } from '@emite-ec/sdk';

const emite = new EmiteClient({
  apiKey: process.env.EMITE_API_KEY!,
  ambiente: 1, // 1 = Pruebas SRI, 2 = Produccion
  autoIdempotency: true,
});

// 1. Emitir factura directamente con JSON stateless
const factura = await emite.facturas.emitir({
  cliente: {
    identificacion: '1793212860001',
    tipo_identificacion: '04',
    razon_social: 'NURO S.A.S.',
    email: 'facturacion@cliente.ec',
  },
  detalles: [
    {
      codigo_principal: 'PLAN-ILIM',
      descripcion: 'Suscripcion SaaS Mensual',
      cantidad: 1,
      precio_con_iva: 9.99, // Desglose automatico exacto de IVA 15%
      impuesto_porcentaje: '15',
    },
  ],
  referencia_externa: 'ORD-2026-0001',
  tiempo_espera_sri: 5, // Opcional: espera hasta 5s para respuesta sincrona en POS
});

// 2. Esperar autorizacion si aun quedo en cola asincrona
const autorizada =
  factura.estado === 'AUTORIZADA'
    ? factura
    : await emite.comprobantes.esperarAutorizacion(factura.id, { timeoutMs: 25_000 });

console.log('Estado SRI:', autorizada.estado, 'Clave:', autorizada.clave_acceso);

// 3. Descargar RIDE PDF (formato 'a4', '80mm' o '58mm') y XML oficial
const ridePdf = await emite.comprobantes.descargarRide(autorizada.id, { formato: 'a4' });
writeFileSync(`factura-${autorizada.secuencial}.pdf`, ridePdf);

const xml = await emite.comprobantes.descargarXml(autorizada.id);
writeFileSync(`factura-${autorizada.secuencial}.xml`, xml, 'utf-8');
```

## Comprobantes electronicos soportados (6 documentos SRI)

| Codigo SRI (`codDoc`) | Comprobante | Metodo del SDK | Version XSD |
| :--- | :--- | :--- | :---: |
| `01` | Factura | `emite.facturas.emitir(payload, opts?)` | `1.1.0` |
| `03` | Liquidacion de Compra | `emite.liquidaciones.emitir(payload, opts?)` | `1.1.0` |
| `04` | Nota de Credito | `emite.notasCredito.emitir(payload, opts?)` | `1.1.0` |
| `05` | Nota de Debito | `emite.notasDebito.emitir(payload, opts?)` | `1.0.0` |
| `06` | Guia de Remision | `emite.guiasRemision.emitir(payload, opts?)` | `1.1.0` |
| `07` | Comprobante de Retencion | `emite.retenciones.emitir(payload, opts?)` | `2.0.0` |

## Modulos completos de `EmiteClient`

- `emite.facturas.emitir(...)`, `emite.liquidaciones.emitir(...)`, `emite.notasCredito.emitir(...)`, `emite.notasDebito.emitir(...)`, `emite.guiasRemision.emitir(...)`, `emite.retenciones.emitir(...)`
- `emite.comprobantes.obtener(idOClave)`: acepta ID numerico, numero `001-001-000000001` o clave de acceso de 49 digitos.
- `emite.comprobantes.listar({ skip, limit })`
- `emite.comprobantes.consultarValidez(clave49, { consultar_sri_en_vivo: true })`
- `emite.comprobantes.descargarXml(idOClave)` (retorna `string` UTF-8)
- `emite.comprobantes.descargarRide(idOClave, { formato: 'a4' | '80mm' | '58mm' })` (retorna `Uint8Array`)
- `emite.comprobantes.reenviarCorreo(idOClave, { email })`
- `emite.comprobantes.enviarWhatsapp(idOClave)`: reenvio del aviso por WhatsApp (API 1.2.0, maximo 2 por comprobante, solo produccion).
- `emite.comprobantes.eliminar(idOClave)` / `anular(idOClave)` (elimina borradores `GENERADA`/`RECHAZADA`; si ya esta `AUTORIZADA`, el SRI exige Nota de Credito `04`).
- `emite.comprobantes.esperarAutorizacion(idOClave, { timeoutMs, intervalMs, signal, lanzarEnRechazo })`
- `emite.consultas.identificacion(numero)` (consulta RUC de 13 digitos SRI + Supercias en sociedades `'9'` o cedula de 10 digitos con minimizacion LOPDP)
- `emite.cuenta.obtener()` (limites, consumo mensual, estado `.p12`, establecimientos y proximos secuenciales)
- `emite.catalogos.obtener()` y `emite.catalogos.obtenerRetenciones()`
- `emite.clientes` (`crear`, `listar`, `obtener`, `actualizar`, `eliminar`)
- `emite.productos` (`crear`, `listar`, `obtener`, `actualizar`, `eliminar`)

## Flujo POS sincrono, Idempotencia y Metadatos de Cuota

Por defecto, `autoIdempotency: true` adjunta un UUID v4 en `Idempotency-Key` para cada emision `POST` y lo reutiliza exactamente igual si ocurriera un reintento automatico ante `429`/`502`/`503`/`504`. Si desactivas `autoIdempotency: false` y no pasas `idempotencyKey`, el SDK **nunca reintenta un POST** para eliminar todo riesgo de duplicar comprobantes.

```ts
const { data, requestId, rateLimit } = await emite.facturas
  .emitir(
    {
      cliente: { identificacion: '9999999999999' },
      detalles: [{ descripcion: 'Almuerzo ejecutivo', cantidad: 1, precio_con_iva: 6.5 }],
      tiempo_espera_sri: 8,
      referencia_externa: 'POS-CAJA1-9042',
    },
    { idempotencyKey: 'pos-caja1-9042' }
  )
  .withResponse();

console.log({ requestId, rateLimit, total: data.importe_total });
// Tambien disponible en emits posteriores mediante `emite.lastRateLimit` y `emite.lastRequestId`
```

## Manejo de errores tipados

Todas las respuestas de error (`{ detail, error_code, request_id }`) se mapean a subclases de `EmiteError`:

```ts
import {
  EmiteAuthError,
  EmiteError,
  EmiteIdempotencyError,
  EmiteRateLimitError,
  EmiteTimeoutError,
  EmiteValidationError,
} from '@emite-ec/sdk';

try {
  await emite.facturas.emitir(payload, { idempotencyKey: 'orden-550' });
} catch (err) {
  if (err instanceof EmiteIdempotencyError) {
    console.error('Conflicto de idempotencia (409):', err.errorCode, err.detail);
  } else if (err instanceof EmiteRateLimitError) {
    console.error('Rate limit excedido. Reintentar en:', err.retryAfterSeconds, 'segundos');
  } else if (err instanceof EmiteValidationError) {
    console.error('Validacion SRI/esquema:', err.errorCode, err.detail, err.requestId);
  } else if (err instanceof EmiteAuthError) {
    console.error('Credencial o plan sin API:', err.errorCode);
  } else if (err instanceof EmiteTimeoutError) {
    console.error('Timeout esperando respuesta HTTP o autorizacion:', err.message);
  } else if (err instanceof EmiteError) {
    console.error('Error B2B:', err.status, err.errorCode, err.requestId);
  }
}
```

## Webhooks HMAC-SHA256 con Anti-Replay (`@emite-ec/sdk/webhooks`)

EMITE firma cada evento saliente usando **HMAC-SHA256**:
- `X-Facturador-Signature-V2`: `t=<unix_ts>,v1=<hex_sha256>` (formato recomendado, firma sobre `${t}.${rawBody}`).
- `X-Facturador-Timestamp`: `<unix_ts>`
- `X-Facturador-Delivery-ID`: ID unico de entrega
- `X-Facturador-Event`: `factura.autorizada`, `factura.rechazada`, `retencion.autorizada`, etc.
- `X-Facturador-Signature`: `sha256=<hex_sha256>` (compatibilidad V1, opt-in con `allowLegacyV1: true`).

### Ejemplo en Express (Node.js)

Usa `express.raw({ type: 'application/json' })` para preservar el cuerpo raw exacto sin re-serializar espacios ni decimales:

```ts
import express from 'express';
import { EmiteWebhookError, parseWebhookEvent } from '@emite-ec/sdk/webhooks';

const app = express();

app.post('/webhooks/emite', express.raw({ type: 'application/json' }), (req, res) => {
  try {
    const evento = parseWebhookEvent(req.body as Buffer, {
      headers: req.headers,
      secret: process.env.EMITE_WEBHOOK_SECRET!,
      toleranceSeconds: 300, // Ventana anti-replay de 5 minutos
    });

    console.log('Evento verificado:', evento.event, evento.deliveryId, evento.payload.clave_acceso);
    res.status(200).json({ recibido: true });
  } catch (err) {
    if (err instanceof EmiteWebhookError) {
      res.status(401).json({ error: err.reason, detalle: err.message });
      return;
    }
    res.status(400).end();
  }
});
```

### Ejemplo en Next.js App Router (Node o Edge / Cloudflare Workers)

Para entornos basados en Web Crypto API (`crypto.subtle`), usa `parseWebhookEventAsync` o `verifyWebhookSignatureAsync`:

```ts
import { NextResponse } from 'next/server';
import { parseWebhookEventAsync } from '@emite-ec/sdk/webhooks';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const evento = await parseWebhookEventAsync(rawBody, {
    headers: request.headers,
    secret: process.env.EMITE_WEBHOOK_SECRET!,
    toleranceSeconds: 300,
  });

  if (evento.event === 'factura.autorizada') {
    // Actualizar factura en tu base de datos usando evento.payload.clave_acceso
  }
  return NextResponse.json({ ok: true });
}
```

## Utilidades locales SRI Ecuador (`@emite-ec/sdk/sri`)

Funciones puras sin llamadas de red para validacion temprana en POS, carritos e-commerce y ERPs:

```ts
import {
  parsearClaveAcceso,
  redondearSri,
  validarClaveAcceso,
  validarIdentificacionEcuador,
} from '@emite-ec/sdk/sri';

validarClaveAcceso('1012202601179321286000120010010000000011234567810'); // true | false (Modulo 11)
const datos = parsearClaveAcceso('1012202601179321286000120010010000000011234567810');
// { fechaEmision: '2026-12-10', tipoComprobante: '01', rucEmisor: '1793212860001', serie: '001-001', ... }

validarIdentificacionEcuador('1710034065'); // { valida: true, tipo: 'CEDULA', validacionLocal: true }
validarIdentificacionEcuador('1790016919001'); // { valida: true, tipo: 'RUC_PRIVADA', modulo11LegadoValido: true, validacionLocal: true }
// Soporta RUCs modernos S.A.S. emitidos por el SRI fuera del Modulo 11 clasico:
validarIdentificacionEcuador('1793212860001'); // { valida: true, tipo: 'RUC_PRIVADA', modulo11LegadoValido: false, validacionLocal: true }

redondearSri(1.005, 2); // 1.01 (HALF_UP estricto sin sesgo IEEE-754)
```

> Nota: `validarIdentificacionEcuador` valida Modulo 10 en cedulas/RUCs naturales y estructura SRI oficial en RUCs de sociedades privadas (`9`) y publicas (`6`), reportando ademas `modulo11LegadoValido` sin rechazar sociedades modernas como S.A.S.

## Enlaces y soporte oficial

- Portal de Desarrolladores: https://developers.emite.ec/
- Repositorio oficial en GitHub: https://github.com/nuroec/emite
- Reporte de errores (Issues): https://github.com/nuroec/emite/issues
- Especificacion OpenAPI 3.1 publica: https://developers.emite.ec/openapi.json
- Coleccion Postman v2.1: https://developers.emite.ec/downloads/emite-b2b-api.postman_collection.json
- Contexto para IAs (`llms.txt`): https://developers.emite.ec/llms.txt
- Planes y precios transparentes: https://emite.ec/planes
- Soporte tecnico Ecuador: `soporte@emite.ec` | WhatsApp `+593 95 890 0756`

Licencia MIT. Derechos de autor (c) 2026 NURO S.A.S. (EMITE.EC).
