import {
  EmiteAuthError,
  EmiteError,
  EmiteIdempotencyError,
  EmiteNetworkError,
  EmiteNotFoundError,
  EmiteRateLimitError,
  EmiteServerError,
  EmiteTimeoutError,
  EmiteValidationError,
  type RateLimitInfo,
  type ValidationDetailItem,
} from './errors.js';
import type { AmbienteSri } from './types/api.js';

export const SDK_NAME = '@emite-ec/sdk';
export const SDK_VERSION = '1.1.0';
export const DEFAULT_BASE_URL = 'https://api.emite.ec/api/v1/b2b';
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RETRIES = 2;

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface EmiteClientOptions {
  /** Llave API B2B de EMITE (formato `id.secreto`). */
  apiKey: string;
  /** Ambiente por defecto para emisiones (`1` = Pruebas SRI gratis, `2` = Produccion). */
  ambiente?: AmbienteSri;
  /** URL base de la API B2B. Por defecto `https://api.emite.ec/api/v1/b2b`. */
  baseUrl?: string;
  /** Timeout por peticion HTTP en milisegundos. Por defecto `30000`. */
  timeoutMs?: number;
  /** Numero maximo de reintentos ante 429/502/503/504 o fallos transitorios de red. Por defecto `2`. */
  maxRetries?: number;
  /** Genera UUID v4 automatico como `Idempotency-Key` en emisiones POST si no se envia una explicita. Por defecto `true`. */
  autoIdempotency?: boolean;
  /** Sufijo opcional para identificar tu ERP/POS en la cabecera `User-Agent`. */
  userAgentSuffix?: string;
  /** Implementacion de `fetch` inyectable para pruebas o proxies corporativos. */
  fetch?: FetchLike;
}

export interface RequestOptions {
  /** Llave de idempotencia unica por operacion de emision (`Idempotency-Key`). */
  idempotencyKey?: string;
  /** Timeout puntual para esta peticion en milisegundos. */
  timeoutMs?: number;
  /** Senal AbortSignal para cancelar la peticion o reintentos. */
  signal?: AbortSignal;
  /** Cabeceras HTTP adicionales para esta peticion. */
  headers?: Record<string, string>;
}

export interface EmiteResponseMeta<T> {
  data: T;
  status: number;
  requestId: string | undefined;
  rateLimit: RateLimitInfo | undefined;
  headers: Headers;
}

/**
 * Promesa compatible con `await` directo (`const res = await emite.facturas.emitir(...)`)
 * que tambien expone `.withResponse()` para leer `requestId` y `rateLimit`.
 */
export class EmitePromise<T> implements Promise<T> {
  readonly [Symbol.toStringTag] = 'EmitePromise';
  private readonly executor: () => Promise<EmiteResponseMeta<T>>;
  private metaPromise: Promise<EmiteResponseMeta<T>> | undefined;

  constructor(executor: () => Promise<EmiteResponseMeta<T>>) {
    this.executor = executor;
  }

  private runMeta(): Promise<EmiteResponseMeta<T>> {
    if (!this.metaPromise) {
      this.metaPromise = this.executor();
    }
    return this.metaPromise;
  }

  /** Devuelve los datos junto con `status`, `requestId`, `rateLimit` y `headers`. */
  withResponse(): Promise<EmiteResponseMeta<T>> {
    return this.runMeta();
  }

  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.runMeta().then((meta) => meta.data).then(onfulfilled, onrejected);
  }

  catch<TResult = never>(
    onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null
  ): Promise<T | TResult> {
    return this.runMeta().then((meta) => meta.data).catch(onrejected);
  }

  finally(onfinally?: (() => void) | null): Promise<T> {
    return this.runMeta().then((meta) => meta.data).finally(onfinally);
  }
}

export function extraerRateLimit(headers: Headers): RateLimitInfo | undefined {
  const limitRaw = headers.get('x-ratelimit-limit');
  const remainingRaw = headers.get('x-ratelimit-remaining');
  const resetRaw = headers.get('x-ratelimit-reset');
  if (limitRaw === null && remainingRaw === null && resetRaw === null) {
    return undefined;
  }
  const limit = Number.parseInt(limitRaw ?? '0', 10);
  const remaining = Number.parseInt(remainingRaw ?? '0', 10);
  const reset = Number.parseInt(resetRaw ?? '0', 10);
  if (Number.isNaN(limit) && Number.isNaN(remaining) && Number.isNaN(reset)) {
    return undefined;
  }
  return {
    limit: Number.isNaN(limit) ? 0 : limit,
    remaining: Number.isNaN(remaining) ? 0 : remaining,
    reset: Number.isNaN(reset) ? 0 : reset,
  };
}

function parsearRetryAfterSegundos(headers: Headers): number | undefined {
  const raw = headers.get('retry-after');
  if (!raw) {
    return undefined;
  }
  const numeric = Number(raw);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return numeric;
  }
  const fechaMs = Date.parse(raw);
  if (!Number.isNaN(fechaMs)) {
    return Math.max(0, Math.ceil((fechaMs - Date.now()) / 1000));
  }
  return undefined;
}

function generarUuidV4(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function crearSenalCombinada(
  timeoutMs: number,
  userSignal?: AbortSignal
): {
  signal: AbortSignal;
  fueTimeout: () => boolean;
  limpiar: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onUserAbort = () => {
    controller.abort(userSignal?.reason);
  };

  if (userSignal) {
    if (userSignal.aborted) {
      controller.abort(userSignal.reason);
    } else {
      userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Timeout tras ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    fueTimeout: () => timedOut,
    limpiar: () => {
      clearTimeout(timer);
      if (userSignal) {
        userSignal.removeEventListener('abort', onUserAbort);
      }
    },
  };
}

async function esperarConCancelacion(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return;
  }
  if (signal?.aborted) {
    throw new EmiteNetworkError({
      message: 'Peticion cancelada por AbortSignal antes de reintentar.',
      errorCode: 'REQUEST_ABORTED',
      cause: signal.reason,
    });
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new EmiteNetworkError({
          message: 'Peticion cancelada por AbortSignal durante la espera de reintento.',
          errorCode: 'REQUEST_ABORTED',
          cause: signal?.reason,
        })
      );
    };
    const timer = setTimeout(() => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function esObjetoSimple(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

function construirMensajeError(
  status: number,
  detail: string | ValidationDetailItem[] | null | undefined,
  rawText: string
): string {
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const partes = detail.map((item) => {
      const loc = Array.isArray(item.loc) ? item.loc.join('.') : '';
      const msg = typeof item.msg === 'string' ? item.msg : JSON.stringify(item);
      return loc ? `${loc}: ${msg}` : msg;
    });
    return `Error de validacion HTTP ${status}: ${partes.join('; ')}`;
  }
  if (rawText.trim()) {
    return `Error HTTP ${status}: ${rawText.slice(0, 300)}`;
  }
  return `Error HTTP ${status} en la API de EMITE`;
}

function construirExcepcionHttp(
  status: number,
  headers: Headers,
  rawBody: unknown,
  rawText: string,
  rateLimit: RateLimitInfo | undefined
): EmiteError {
  const requestIdHeader = headers.get('x-request-id') ?? headers.get('x-correlation-id') ?? undefined;
  let detail: string | ValidationDetailItem[] | null | undefined;
  let errorCode: string | undefined;
  let requestId = requestIdHeader;

  if (esObjetoSimple(rawBody)) {
    if (typeof rawBody.detail === 'string' || Array.isArray(rawBody.detail) || rawBody.detail === null) {
      detail = rawBody.detail as string | ValidationDetailItem[] | null;
    }
    if (typeof rawBody.error_code === 'string') {
      errorCode = rawBody.error_code;
    }
    if (typeof rawBody.request_id === 'string') {
      requestId = rawBody.request_id;
    }
  }

  const message = construirMensajeError(status, detail, rawText);
  const baseParams = {
    message,
    status,
    errorCode: errorCode ?? `HTTP_${status}`,
    detail,
    requestId,
    rateLimit,
    rawBody: rawBody ?? rawText,
  };

  if (status === 401 || status === 403) {
    return new EmiteAuthError(baseParams);
  }
  if (status === 404) {
    return new EmiteNotFoundError(baseParams);
  }
  if (status === 409) {
    return new EmiteIdempotencyError(baseParams);
  }
  if (status === 400 || status === 422) {
    return new EmiteValidationError(baseParams);
  }
  if (status === 429) {
    return new EmiteRateLimitError({
      ...baseParams,
      retryAfterSeconds: parsearRetryAfterSegundos(headers),
    });
  }
  if (status >= 500 || status === 402) {
    return new EmiteServerError(baseParams);
  }
  return new EmiteError(baseParams);
}

export interface InternalRequestConfig {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  options?: RequestOptions;
  /** True para endpoints POST de emision que soportan Idempotency-Key. */
  supportsIdempotency?: boolean;
  /** Formato esperado de respuesta exitosa. Por defecto `'json'`. */
  responseType?: 'json' | 'text' | 'bytes';
  /** Cabecera Accept explicita (por ejemplo `application/xml` o `application/pdf`). */
  accept?: string;
}

export class EmiteHttpTransport {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly defaultAmbiente: AmbienteSri | undefined;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly autoIdempotency: boolean;
  readonly userAgent: string;
  private readonly fetchImpl: FetchLike;

  lastRateLimit: RateLimitInfo | undefined;
  lastRequestId: string | undefined;

  constructor(options: EmiteClientOptions) {
    if (!options || typeof options.apiKey !== 'string' || !options.apiKey.trim()) {
      throw new EmiteAuthError({
        message: 'Debes proporcionar una apiKey valida al inicializar EmiteClient.',
        errorCode: 'MISSING_API_KEY',
      });
    }
    const fetchFn = options.fetch ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new EmiteNetworkError({
        message: 'No se encontro una implementacion global de fetch; inyecta `fetch` en EmiteClientOptions.',
        errorCode: 'FETCH_UNAVAILABLE',
      });
    }

    this.apiKey = options.apiKey.trim();
    this.defaultAmbiente = options.ambiente;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.autoIdempotency = options.autoIdempotency ?? true;
    const suffix = options.userAgentSuffix ? ` (${options.userAgentSuffix.trim()})` : '';
    this.userAgent = `emite-sdk-ts/${SDK_VERSION}${suffix}`;
    this.fetchImpl = fetchFn;
  }

  request<T>(config: InternalRequestConfig): EmitePromise<T> {
    return new EmitePromise<T>(() => this.executeWithRetries<T>(config));
  }

  private buildUrl(path: string, query?: Record<string, string | number | boolean | undefined>): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${normalizedPath}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) {
          url.searchParams.set(k, String(v));
        }
      }
    }
    return url.toString();
  }

  private resolverIdempotencyKey(config: InternalRequestConfig): string | undefined {
    const explicit = config.options?.idempotencyKey?.trim();
    if (explicit) {
      return explicit;
    }
    if (config.supportsIdempotency && this.autoIdempotency) {
      return generarUuidV4();
    }
    return undefined;
  }

  private puedeReintentar(method: string, idempotencyKey: string | undefined, status?: number): boolean {
    if (status !== undefined && status !== 429 && status !== 502 && status !== 503 && status !== 504) {
      return false;
    }
    // Regla anti-duplicados: jamas reintentar POST sin Idempotency-Key activa
    if (method === 'POST' && !idempotencyKey) {
      return false;
    }
    return method === 'GET' || method === 'PUT' || method === 'DELETE' || (method === 'POST' && Boolean(idempotencyKey));
  }

  private calcularBackoffMs(intento: number, retryAfterSeconds?: number): number {
    if (retryAfterSeconds !== undefined && retryAfterSeconds >= 0) {
      return Math.min(retryAfterSeconds * 1000, 15_000);
    }
    const base = 300 * Math.pow(2, intento);
    const jitter = Math.floor(Math.random() * 100);
    return Math.min(base + jitter, 10_000);
  }

  private async executeWithRetries<T>(config: InternalRequestConfig): Promise<EmiteResponseMeta<T>> {
    const url = this.buildUrl(config.path, config.query);
    const timeoutMs = config.options?.timeoutMs ?? this.timeoutMs;
    const idempotencyKey = this.resolverIdempotencyKey(config);

    const headers: Record<string, string> = {
      'X-API-Key': this.apiKey,
      'User-Agent': this.userAgent,
      Accept: config.accept ?? 'application/json',
      ...(config.options?.headers ?? {}),
    };

    let bodySerialized: string | undefined;
    if (config.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodySerialized = JSON.stringify(config.body);
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    let ultimoError: EmiteError | undefined;

    for (let intento = 0; intento <= this.maxRetries; intento += 1) {
      const { signal, fueTimeout, limpiar } = crearSenalCombinada(timeoutMs, config.options?.signal);
      try {
        const response = await this.fetchImpl(url, {
          method: config.method,
          headers,
          body: bodySerialized,
          signal,
        });
        limpiar();

        const rateLimit = extraerRateLimit(response.headers);
        const requestId = response.headers.get('x-request-id') ?? response.headers.get('x-correlation-id') ?? undefined;
        if (rateLimit) {
          this.lastRateLimit = rateLimit;
        }
        if (requestId) {
          this.lastRequestId = requestId;
        }

        if (!response.ok) {
          const rawText = await response.text();
          let rawJson: unknown;
          try {
            rawJson = rawText ? JSON.parse(rawText) : undefined;
          } catch {
            rawJson = undefined;
          }
          const err = construirExcepcionHttp(response.status, response.headers, rawJson, rawText, rateLimit);
          if (err.requestId) {
            this.lastRequestId = err.requestId;
          }

          if (intento < this.maxRetries && this.puedeReintentar(config.method, idempotencyKey, response.status)) {
            ultimoError = err;
            const retryAfter = err instanceof EmiteRateLimitError ? err.retryAfterSeconds : undefined;
            await esperarConCancelacion(this.calcularBackoffMs(intento, retryAfter), config.options?.signal);
            continue;
          }
          throw err;
        }

        let data: unknown;
        if (config.responseType === 'bytes') {
          const buffer = await response.arrayBuffer();
          data = new Uint8Array(buffer);
        } else if (config.responseType === 'text') {
          const buffer = await response.arrayBuffer();
          data = new TextDecoder('utf-8').decode(buffer);
        } else {
          const texto = await response.text();
          data = texto ? JSON.parse(texto) : {};
        }

        return {
          data: data as T,
          status: response.status,
          requestId,
          rateLimit,
          headers: response.headers,
        };
      } catch (caught) {
        limpiar();

        if (caught instanceof EmiteError) {
          throw caught;
        }

        if (config.options?.signal?.aborted) {
          throw new EmiteNetworkError({
            message: 'La peticion fue cancelada mediante AbortSignal.',
            errorCode: 'REQUEST_ABORTED',
            cause: caught,
          });
        }

        if (fueTimeout()) {
          const errTimeout = new EmiteTimeoutError({
            message: `Tiempo de espera agotado (${timeoutMs}ms) al invocar ${config.method} ${config.path}.`,
            errorCode: 'REQUEST_TIMEOUT',
            cause: caught,
          });
          if (intento < this.maxRetries && this.puedeReintentar(config.method, idempotencyKey)) {
            ultimoError = errTimeout;
            await esperarConCancelacion(this.calcularBackoffMs(intento), config.options?.signal);
            continue;
          }
          throw errTimeout;
        }

        const errRed = new EmiteNetworkError({
          message:
            caught instanceof Error
              ? `Error de red al invocar ${config.method} ${config.path}: ${caught.message}`
              : `Error de red inesperado al invocar ${config.method} ${config.path}.`,
          errorCode: 'NETWORK_ERROR',
          cause: caught,
        });
        if (intento < this.maxRetries && this.puedeReintentar(config.method, idempotencyKey)) {
          ultimoError = errRed;
          await esperarConCancelacion(this.calcularBackoffMs(intento), config.options?.signal);
          continue;
        }
        throw errRed;
      }
    }

    throw ultimoError ?? new EmiteError({ message: 'Error desconocido ejecutando peticion B2B.' });
  }
}
