/** Informacion de cuotas por ventana enviada por el limitador de tasa de EMITE. */
export interface RateLimitInfo {
  /** Limite maximo de peticiones por minuto del plan activo. */
  limit: number;
  /** Peticiones restantes en la ventana actual de 60 segundos. */
  remaining: number;
  /** Timestamp Unix (segundos) en que se reinicia la ventana. */
  reset: number;
}

export type ValidationDetailItem = {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
  [clave: string]: unknown;
};

export interface EmiteErrorParams {
  message: string;
  status?: number;
  errorCode?: string;
  detail?: string | ValidationDetailItem[] | null;
  requestId?: string;
  rateLimit?: RateLimitInfo;
  rawBody?: unknown;
  cause?: unknown;
}

/** Error base para cualquier fallo devuelto por la API B2B de EMITE o la capa de red. */
export class EmiteError extends Error {
  readonly status: number | undefined;
  readonly errorCode: string;
  readonly detail: string | ValidationDetailItem[] | null | undefined;
  readonly requestId: string | undefined;
  readonly rateLimit: RateLimitInfo | undefined;
  readonly rawBody: unknown;

  constructor(params: EmiteErrorParams) {
    super(params.message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = new.target.name;
    this.status = params.status;
    this.errorCode = params.errorCode ?? 'EMITE_ERROR';
    this.detail = params.detail;
    this.requestId = params.requestId;
    this.rateLimit = params.rateLimit;
    this.rawBody = params.rawBody;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Error de autenticacion o autorizacion (HTTP 401/403, e.g. UNAUTHORIZED_API_KEY, PLAN_API_DISABLED). */
export class EmiteAuthError extends EmiteError {}

/** Error de validacion tributaria o de esquema (HTTP 400/422, e.g. INVALID_IDENTIFICATION, VALIDATION_ERROR). */
export class EmiteValidationError extends EmiteError {}

/** Error de conflicto o idempotencia (HTTP 409, e.g. IDEMPOTENCY_PAYLOAD_MISMATCH, CANNOT_DELETE_AUTHORIZED). */
export class EmiteIdempotencyError extends EmiteError {}

/** Error de limite de tasa superado (HTTP 429). */
export class EmiteRateLimitError extends EmiteError {
  readonly retryAfterSeconds: number | undefined;

  constructor(params: EmiteErrorParams & { retryAfterSeconds?: number }) {
    super(params);
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

/** Recurso no encontrado en el tenant o SRI (HTTP 404). */
export class EmiteNotFoundError extends EmiteError {}

/** Error interno del servidor o intermitencia aguas arriba (HTTP 5xx, cuota 402). */
export class EmiteServerError extends EmiteError {}

/** Timeout de la peticion HTTP o del polling de espera de autorizacion. */
export class EmiteTimeoutError extends EmiteError {}

/** Error de conectividad de red antes de recibir respuesta HTTP. */
export class EmiteNetworkError extends EmiteError {}

export type EmiteWebhookErrorReason =
  | 'MISSING_SIGNATURE'
  | 'INVALID_FORMAT'
  | 'TIMESTAMP_MISMATCH'
  | 'TIMESTAMP_EXPIRED'
  | 'SIGNATURE_MISMATCH'
  | 'INVALID_PAYLOAD'
  | 'CRYPTO_UNAVAILABLE';

/** Error lanzado al fallar la verificacion HMAC o la ventana anti-replay de un webhook. */
export class EmiteWebhookError extends Error {
  readonly reason: EmiteWebhookErrorReason;

  constructor(reason: EmiteWebhookErrorReason, message: string) {
    super(message);
    this.name = 'EmiteWebhookError';
    this.reason = reason;
    Object.setPrototypeOf(this, EmiteWebhookError.prototype);
  }
}
