import { createHmac, timingSafeEqual, webcrypto } from 'node:crypto';
import { EmiteWebhookError } from './errors.js';

export type WebhookHeaderInput = Headers | Record<string, string | string[] | undefined>;

export type EmiteWebhookEventType =
  | 'factura.autorizada'
  | 'factura.rechazada'
  | 'factura.anulada'
  | 'liquidacion_compra.autorizada'
  | 'liquidacion_compra.rechazada'
  | 'nota_credito.autorizada'
  | 'nota_credito.rechazada'
  | 'nota_debito.autorizada'
  | 'nota_debito.rechazada'
  | 'guia_remision.autorizada'
  | 'guia_remision.rechazada'
  | 'retencion.autorizada'
  | 'retencion.rechazada'
  | 'comprobante.anulado'
  | (string & {});

export interface WebhookComprobantePayload {
  comprobante_id: number;
  clave_acceso: string;
  estado: string;
  tipo_comprobante?: string;
  numero_autorizacion?: string | null;
  secuencial?: string | null;
  mensaje?: string | null;
  ambiente?: number;
  fecha_emision?: string | null;
  subtotal_sin_impuestos?: number;
  subtotal_0?: number;
  iva?: number;
  importe_total?: number;
  cliente?: {
    identificacion: string;
    razon_social: string;
    email?: string | null;
  } | null;
  detalles?: Array<{
    descripcion: string;
    cantidad: number;
    precio_unitario: number;
    precio_total_sin_impuesto: number;
  }>;
  enlaces?: {
    ride_pdf?: string;
    xml_autorizado?: string;
  };
  [clave: string]: unknown;
}

export interface VerifyWebhookSignatureOptions {
  /** Cuerpo raw recibido en la peticion POST (string UTF-8 o Uint8Array sin alterar). */
  payload: string | Uint8Array;
  /** Cabeceras HTTP recibidas (objeto Headers, IncomingHttpHeaders o diccionario plano). */
  headers: WebhookHeaderInput;
  /** Secreto del webhook configurado en EMITE (`secreto_firma`). */
  secret: string;
  /** Ventana de tolerancia anti-replay en segundos. Por defecto `300` (5 minutos). */
  toleranceSeconds?: number;
  /** Permite verificar `X-Facturador-Signature` (V1) unicamente cuando V2 no este presente. Por defecto `false`. */
  allowLegacyV1?: boolean;
  /** Timestamp Unix actual en segundos (util para pruebas deterministicas). */
  nowSeconds?: number;
}

export interface VerifiedWebhookMeta {
  version: 'v2' | 'v1';
  timestamp: number | undefined;
  deliveryId: string | undefined;
  event: EmiteWebhookEventType | undefined;
}

export interface EmiteWebhookEvent<TPayload = WebhookComprobantePayload> {
  event: EmiteWebhookEventType;
  deliveryId: string | undefined;
  timestamp: number | undefined;
  version: 'v2' | 'v1';
  payload: TPayload;
}

const DEFAULT_TOLERANCE_SECONDS = 300;
const HEX_SHA256_REGEX = /^[0-9a-f]{64}$/i;

function leerHeaderCaseInsensitive(headers: WebhookHeaderInput, nombre: string): string | undefined {
  const target = nombre.toLowerCase();
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    const val = headers.get(target);
    return val ?? undefined;
  }
  const obj = headers as Record<string, string | string[] | undefined>;
  for (const [k, v] of Object.entries(obj)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) {
        return v[0];
      }
      return v;
    }
  }
  return undefined;
}

function payloadABytes(payload: string | Uint8Array): Uint8Array {
  if (typeof payload === 'string') {
    return new TextEncoder().encode(payload);
  }
  if (payload instanceof Uint8Array) {
    return payload;
  }
  throw new EmiteWebhookError(
    'INVALID_PAYLOAD',
    'El payload del webhook debe entregarse como raw string UTF-8 o Uint8Array.'
  );
}

function parsearSignatureV2(headerVal: string): { timestamp: number; firmasHex: string[] } {
  const partes = headerVal
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  let timestampStr: string | undefined;
  const firmasHex: string[] = [];

  for (const parte of partes) {
    const idx = parte.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const clave = parte.slice(0, idx).trim();
    const valor = parte.slice(idx + 1).trim();
    if (clave === 't') {
      timestampStr = valor;
    } else if (clave === 'v1' && HEX_SHA256_REGEX.test(valor)) {
      firmasHex.push(valor.toLowerCase());
    }
  }

  if (!timestampStr || !/^\d+$/.test(timestampStr) || firmasHex.length === 0) {
    throw new EmiteWebhookError(
      'INVALID_FORMAT',
      'La cabecera X-Facturador-Signature-V2 debe tener el formato `t=<unix_ts>,v1=<hex_sha256>`.'
    );
  }

  const timestamp = Number.parseInt(timestampStr, 10);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    throw new EmiteWebhookError('INVALID_FORMAT', 'Timestamp invalido en X-Facturador-Signature-V2.');
  }

  return { timestamp, firmasHex };
}

function validarCoherenciaYVigenciaTimestamp(
  timestamp: number,
  headers: WebhookHeaderInput,
  toleranceSeconds: number,
  nowSeconds?: number
): void {
  const headerTsRaw = leerHeaderCaseInsensitive(headers, 'x-facturador-timestamp');
  if (headerTsRaw !== undefined) {
    const headerTsClean = headerTsRaw.trim();
    if (!/^\d+$/.test(headerTsClean) || Number.parseInt(headerTsClean, 10) !== timestamp) {
      throw new EmiteWebhookError(
        'TIMESTAMP_MISMATCH',
        'X-Facturador-Timestamp no coincide con el parametro t= de X-Facturador-Signature-V2.'
      );
    }
  }

  const now = nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > toleranceSeconds) {
    throw new EmiteWebhookError(
      'TIMESTAMP_EXPIRED',
      `El webhook excede la ventana anti-replay de ${toleranceSeconds} segundos.`
    );
  }
}

function concatenarMensajeV2(timestamp: number, payloadBytes: Uint8Array): Uint8Array {
  const prefijo = new TextEncoder().encode(`${timestamp}.`);
  const combinado = new Uint8Array(prefijo.length + payloadBytes.length);
  combinado.set(prefijo, 0);
  combinado.set(payloadBytes, prefijo.length);
  return combinado;
}

function hexABytes(hex: string): Uint8Array {
  const clean = hex.toLowerCase();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function comparacionTiempoConstanteBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function calcularHmacNode(secret: string, data: Uint8Array): Uint8Array {
  return new Uint8Array(createHmac('sha256', Buffer.from(secret, 'utf-8')).update(data).digest());
}

async function calcularHmacWebCrypto(secret: string, data: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle ?? webcrypto?.subtle;
  if (!subtle) {
    throw new EmiteWebhookError(
      'CRYPTO_UNAVAILABLE',
      'Web Crypto API (crypto.subtle) no esta disponible en este entorno.'
    );
  }
  const secretBytes = new TextEncoder().encode(secret);
  const key = await subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await subtle.sign('HMAC', key, new Uint8Array(data));
  return new Uint8Array(signature);
}

/** Calcula la firma hexadecimal HMAC-SHA256 V1 (`sha256=<hex>`) compatible con EMITE. */
export function computeWebhookSignatureV1(payload: string | Uint8Array, secret: string): string {
  const bytes = payloadABytes(payload);
  return `sha256=${Buffer.from(calcularHmacNode(secret, bytes)).toString('hex')}`;
}

/** Calcula la firma hexadecimal HMAC-SHA256 V2 anti-replay (`t=<ts>,v1=<hex>`) compatible con EMITE. */
export function computeWebhookSignatureV2(
  payload: string | Uint8Array,
  secret: string,
  timestampSeconds: number
): string {
  const bytes = payloadABytes(payload);
  const firmado = concatenarMensajeV2(timestampSeconds, bytes);
  const digest = Buffer.from(calcularHmacNode(secret, firmado)).toString('hex');
  return `t=${timestampSeconds},v1=${digest}`;
}

function extraerFirmaLegacyV1(headerVal: string): string {
  const limpio = headerVal.trim();
  const hex = limpio.toLowerCase().startsWith('sha256=') ? limpio.slice(7).trim() : limpio;
  if (!HEX_SHA256_REGEX.test(hex)) {
    throw new EmiteWebhookError(
      'INVALID_FORMAT',
      'La cabecera X-Facturador-Signature (V1) debe tener el formato `sha256=<hex_sha256>`.'
    );
  }
  return hex.toLowerCase();
}

function construirResultado(
  version: 'v2' | 'v1',
  timestamp: number | undefined,
  headers: WebhookHeaderInput
): VerifiedWebhookMeta {
  const deliveryId = leerHeaderCaseInsensitive(headers, 'x-facturador-delivery-id')?.trim();
  const event = leerHeaderCaseInsensitive(headers, 'x-facturador-event')?.trim() as
    | EmiteWebhookEventType
    | undefined;
  return {
    version,
    timestamp,
    deliveryId: deliveryId || undefined,
    event: event || undefined,
  };
}

/**
 * Verifica de forma sincrona (Node.js `node:crypto` + `timingSafeEqual`) la firma HMAC-SHA256
 * y ventana anti-replay de un webhook emitido por EMITE.
 */
export function verifyWebhookSignature(options: VerifyWebhookSignatureOptions): VerifiedWebhookMeta {
  const {
    payload,
    headers,
    secret,
    toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
    allowLegacyV1 = false,
    nowSeconds,
  } = options;

  if (!secret) {
    throw new EmiteWebhookError('MISSING_SIGNATURE', 'El secreto del webhook es obligatorio para verificar firmas.');
  }

  const payloadBytes = payloadABytes(payload);
  const sigV2 = leerHeaderCaseInsensitive(headers, 'x-facturador-signature-v2');

  if (sigV2 && sigV2.trim()) {
    const { timestamp, firmasHex } = parsearSignatureV2(sigV2);
    validarCoherenciaYVigenciaTimestamp(timestamp, headers, toleranceSeconds, nowSeconds);
    const esperado = Buffer.from(calcularHmacNode(secret, concatenarMensajeV2(timestamp, payloadBytes)));
    const coincide = firmasHex.some((hex) => {
      const recibido = Buffer.from(hexABytes(hex));
      return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
    });
    if (!coincide) {
      throw new EmiteWebhookError(
        'SIGNATURE_MISMATCH',
        'La firma HMAC-SHA256 V2 del webhook no coincide con el payload recibido.'
      );
    }
    return construirResultado('v2', timestamp, headers);
  }

  if (allowLegacyV1) {
    const sigV1 = leerHeaderCaseInsensitive(headers, 'x-facturador-signature');
    if (!sigV1 || !sigV1.trim()) {
      throw new EmiteWebhookError(
        'MISSING_SIGNATURE',
        'No se encontro X-Facturador-Signature-V2 ni X-Facturador-Signature.'
      );
    }
    const hexV1 = extraerFirmaLegacyV1(sigV1);
    const esperado = Buffer.from(calcularHmacNode(secret, payloadBytes));
    const recibido = Buffer.from(hexABytes(hexV1));
    if (recibido.length !== esperado.length || !timingSafeEqual(recibido, esperado)) {
      throw new EmiteWebhookError(
        'SIGNATURE_MISMATCH',
        'La firma HMAC-SHA256 V1 del webhook no coincide con el payload recibido.'
      );
    }
    return construirResultado('v1', undefined, headers);
  }

  throw new EmiteWebhookError(
    'MISSING_SIGNATURE',
    'Falta la cabecera obligatoria X-Facturador-Signature-V2 para validar el webhook.'
  );
}

/**
 * Version asincrona basada exclusivamente en Web Crypto API (`crypto.subtle`) y comparacion
 * en tiempo constante, compatible con Node.js 18+, Cloudflare Workers, Deno, Bun y Next.js Edge.
 */
export async function verifyWebhookSignatureAsync(
  options: VerifyWebhookSignatureOptions
): Promise<VerifiedWebhookMeta> {
  const {
    payload,
    headers,
    secret,
    toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
    allowLegacyV1 = false,
    nowSeconds,
  } = options;

  if (!secret) {
    throw new EmiteWebhookError('MISSING_SIGNATURE', 'El secreto del webhook es obligatorio para verificar firmas.');
  }

  const payloadBytes = payloadABytes(payload);
  const sigV2 = leerHeaderCaseInsensitive(headers, 'x-facturador-signature-v2');

  if (sigV2 && sigV2.trim()) {
    const { timestamp, firmasHex } = parsearSignatureV2(sigV2);
    validarCoherenciaYVigenciaTimestamp(timestamp, headers, toleranceSeconds, nowSeconds);
    const esperado = await calcularHmacWebCrypto(secret, concatenarMensajeV2(timestamp, payloadBytes));
    const coincide = firmasHex.some((hex) => comparacionTiempoConstanteBytes(hexABytes(hex), esperado));
    if (!coincide) {
      throw new EmiteWebhookError(
        'SIGNATURE_MISMATCH',
        'La firma HMAC-SHA256 V2 del webhook no coincide con el payload recibido.'
      );
    }
    return construirResultado('v2', timestamp, headers);
  }

  if (allowLegacyV1) {
    const sigV1 = leerHeaderCaseInsensitive(headers, 'x-facturador-signature');
    if (!sigV1 || !sigV1.trim()) {
      throw new EmiteWebhookError(
        'MISSING_SIGNATURE',
        'No se encontro X-Facturador-Signature-V2 ni X-Facturador-Signature.'
      );
    }
    const hexV1 = extraerFirmaLegacyV1(sigV1);
    const esperado = await calcularHmacWebCrypto(secret, payloadBytes);
    if (!comparacionTiempoConstanteBytes(hexABytes(hexV1), esperado)) {
      throw new EmiteWebhookError(
        'SIGNATURE_MISMATCH',
        'La firma HMAC-SHA256 V1 del webhook no coincide con el payload recibido.'
      );
    }
    return construirResultado('v1', undefined, headers);
  }

  throw new EmiteWebhookError(
    'MISSING_SIGNATURE',
    'Falta la cabecera obligatoria X-Facturador-Signature-V2 para validar el webhook.'
  );
}

function decodificarJsonPayload<TPayload>(payload: string | Uint8Array): TPayload {
  const texto = typeof payload === 'string' ? payload : new TextDecoder('utf-8').decode(payload);
  try {
    return JSON.parse(texto) as TPayload;
  } catch {
    throw new EmiteWebhookError('INVALID_PAYLOAD', 'El cuerpo del webhook no contiene un JSON valido.');
  }
}

/** Verifica firma + anti-replay de forma sincrona y devuelve el evento tipado de EMITE. */
export function parseWebhookEvent<TPayload = WebhookComprobantePayload>(
  payload: string | Uint8Array,
  options: Omit<VerifyWebhookSignatureOptions, 'payload'>
): EmiteWebhookEvent<TPayload> {
  const meta = verifyWebhookSignature({ ...options, payload });
  const parsed = decodificarJsonPayload<TPayload>(payload);
  const eventFromBody =
    typeof parsed === 'object' && parsed !== null && typeof (parsed as Record<string, unknown>).estado === 'string'
      ? ((parsed as Record<string, unknown>).estado as string)
      : 'comprobante.evento';
  return {
    event: meta.event ?? eventFromBody,
    deliveryId: meta.deliveryId,
    timestamp: meta.timestamp,
    version: meta.version,
    payload: parsed,
  };
}

/** Verifica firma + anti-replay con Web Crypto API y devuelve el evento tipado de EMITE. */
export async function parseWebhookEventAsync<TPayload = WebhookComprobantePayload>(
  payload: string | Uint8Array,
  options: Omit<VerifyWebhookSignatureOptions, 'payload'>
): Promise<EmiteWebhookEvent<TPayload>> {
  const meta = await verifyWebhookSignatureAsync({ ...options, payload });
  const parsed = decodificarJsonPayload<TPayload>(payload);
  const eventFromBody =
    typeof parsed === 'object' && parsed !== null && typeof (parsed as Record<string, unknown>).estado === 'string'
      ? ((parsed as Record<string, unknown>).estado as string)
      : 'comprobante.evento';
  return {
    event: meta.event ?? eventFromBody,
    deliveryId: meta.deliveryId,
    timestamp: meta.timestamp,
    version: meta.version,
    payload: parsed,
  };
}
