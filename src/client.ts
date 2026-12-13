import { EmiteError, EmiteTimeoutError, type RateLimitInfo } from './errors.js';
import {
  EmiteHttpTransport,
  type EmitePromise,
  type EmiteClientOptions,
  type RequestOptions,
} from './http.js';
import type {
  AmbienteSri,
  CatalogosResponse,
  CatalogosRetencionesResponse,
  ClienteCreate,
  ClienteResponse,
  ClienteUpdate,
  ComprobanteResponse,
  ConsultaIdentificacionResponse,
  ConsultaValidezResponse,
  ConsultarValidezParams,
  CuentaResponse,
  DescargarRideParams,
  EliminarResponse,
  EsperarAutorizacionParams,
  FacturaCreate,
  GuiaRemisionCreate,
  LiquidacionCompraCreate,
  NotaCreditoCreate,
  NotaDebitoCreate,
  PaginacionParams,
  ProductoCreate,
  ProductoResponse,
  ProductoUpdate,
  ReenviarCorreoRequest,
  ReenviarCorreoResponse,
  EnviarWhatsAppResponse,
  RetencionCreate,
} from './types/api.js';

const ESTADOS_TERMINALES = new Set(['AUTORIZADA', 'RECHAZADA', 'ANULADA', 'ERROR', 'ERROR_FIRMA']);

async function esperarMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new EmiteError({
      message: 'Espera de autorizacion cancelada por AbortSignal.',
      errorCode: 'POLLING_ABORTED',
      cause: signal.reason,
    });
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new EmiteError({
          message: 'Espera de autorizacion cancelada por AbortSignal.',
          errorCode: 'POLLING_ABORTED',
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

function aplicarAmbientePorDefecto<T extends { ambiente?: AmbienteSri | null }>(
  payload: T,
  ambientePorDefecto: AmbienteSri | undefined
): T {
  if (payload.ambiente === undefined && ambientePorDefecto !== undefined) {
    return { ...payload, ambiente: ambientePorDefecto };
  }
  return payload;
}

class RecursoEmision<TPayload extends { ambiente?: AmbienteSri | null }> {
  constructor(
    private readonly transport: EmiteHttpTransport,
    private readonly endpoint: string
  ) {}

  emitir(payload: TPayload, options?: RequestOptions): EmitePromise<ComprobanteResponse> {
    return this.transport.request<ComprobanteResponse>({
      method: 'POST',
      path: this.endpoint,
      body: aplicarAmbientePorDefecto(payload, this.transport.defaultAmbiente),
      options,
      supportsIdempotency: true,
    });
  }
}

export class ComprobantesResource {
  constructor(private readonly transport: EmiteHttpTransport) {}

  /** Lista los comprobantes emitidos del tenant ordenados del mas reciente al mas antiguo. */
  listar(params?: PaginacionParams, options?: RequestOptions): EmitePromise<ComprobanteResponse[]> {
    return this.transport.request<ComprobanteResponse[]>({
      method: 'GET',
      path: '/comprobantes',
      query: {
        skip: params?.skip,
        limit: params?.limit,
      },
      options,
    });
  }

  /**
   * Obtiene el detalle de un comprobante por ID numerico, numero `001-001-000000001`
   * o clave de acceso de 49 digitos.
   */
  obtener(idOClave: number | string, options?: RequestOptions): EmitePromise<ComprobanteResponse> {
    return this.transport.request<ComprobanteResponse>({
      method: 'GET',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}`,
      options,
    });
  }

  /**
   * Valida una clave de acceso de 49 digitos contra el sistema local y opcionalmente en vivo ante el SRI.
   */
  consultarValidez(
    claveAcceso: string,
    params?: ConsultarValidezParams,
    options?: RequestOptions
  ): EmitePromise<ConsultaValidezResponse> {
    return this.transport.request<ConsultaValidezResponse>({
      method: 'GET',
      path: `/comprobantes/consultar/${encodeURIComponent(claveAcceso)}`,
      query: {
        consultar_sri_en_vivo: params?.consultar_sri_en_vivo,
      },
      options,
    });
  }

  /** Descarga el XML oficial (autorizado si existe, caso contrario firmado/generado) como cadena UTF-8. */
  descargarXml(idOClave: number | string, options?: RequestOptions): EmitePromise<string> {
    return this.transport.request<string>({
      method: 'GET',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}/xml`,
      options,
      responseType: 'text',
      accept: 'application/xml, text/xml',
    });
  }

  /** Descarga el RIDE en PDF (`a4`, `80mm` o `58mm`) como arreglo de bytes `Uint8Array`. */
  descargarRide(
    idOClave: number | string,
    params?: DescargarRideParams,
    options?: RequestOptions
  ): EmitePromise<Uint8Array> {
    return this.transport.request<Uint8Array>({
      method: 'GET',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}/ride`,
      query: {
        formato: params?.formato,
      },
      options,
      responseType: 'bytes',
      accept: 'application/pdf',
    });
  }

  /** Alias semantico de `descargarRide` correspondiente al path `/comprobantes/{id}/pdf`. */
  descargarPdf(
    idOClave: number | string,
    params?: DescargarRideParams,
    options?: RequestOptions
  ): EmitePromise<Uint8Array> {
    return this.transport.request<Uint8Array>({
      method: 'GET',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}/pdf`,
      query: {
        formato: params?.formato,
      },
      options,
      responseType: 'bytes',
      accept: 'application/pdf',
    });
  }

  /** Reenvia el RIDE PDF y XML autorizado al correo del cliente o a una direccion alterna. */
  reenviarCorreo(
    idOClave: number | string,
    payload: ReenviarCorreoRequest = {},
    options?: RequestOptions
  ): EmitePromise<ReenviarCorreoResponse> {
    return this.transport.request<ReenviarCorreoResponse>({
      method: 'POST',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}/reenviar-correo`,
      body: payload,
      options,
    });
  }

  /**
   * Reenvia por WhatsApp el aviso de un comprobante autorizado en produccion (maximo 2 por comprobante).
   * Responde 202 con el aviso en cola. Errores: 400 (pruebas o no autorizado), 403 `PLAN_WHATSAPP_DISABLED`,
   * 404 `DOCUMENT_NOT_FOUND`, 409 por motivo operativo (`LIMITE_REENVIOS`, `SIN_CUPO`, `BLOQUEADO_BYO`, ...).
   */
  enviarWhatsapp(idOClave: number | string, options?: RequestOptions): EmitePromise<EnviarWhatsAppResponse> {
    return this.transport.request<EnviarWhatsAppResponse>({
      method: 'POST',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}/enviar-whatsapp`,
      options,
    });
  }

  /**
   * Elimina un comprobante si aun esta en estado `GENERADA` o `RECHAZADA`.
   * Si ya esta `AUTORIZADA`, la API devuelve 400/409 (`CANNOT_DELETE_AUTHORIZED`).
   */
  eliminar(idOClave: number | string, options?: RequestOptions): EmitePromise<EliminarResponse> {
    return this.transport.request<EliminarResponse>({
      method: 'DELETE',
      path: `/comprobantes/${encodeURIComponent(String(idOClave))}`,
      options,
    });
  }

  /** Alias de `eliminar` alineado con el endpoint `DELETE /comprobantes/{id}`. */
  anular(idOClave: number | string, options?: RequestOptions): EmitePromise<EliminarResponse> {
    return this.eliminar(idOClave, options);
  }

  /**
   * Realiza polling hasta que el comprobante alcance un estado terminal (`AUTORIZADA`, `RECHAZADA`, `ERROR`, etc.)
   * o venza `timeoutMs` (lanzando `EmiteTimeoutError`).
   */
  async esperarAutorizacion(
    idOClave: number | string,
    params: EsperarAutorizacionParams = {}
  ): Promise<ComprobanteResponse> {
    const timeoutMs = params.timeoutMs ?? 30_000;
    const intervalMs = Math.max(100, params.intervalMs ?? 1_500);
    const inicio = Date.now();

    while (true) {
      const comp = await this.obtener(idOClave, { signal: params.signal });
      if (ESTADOS_TERMINALES.has(comp.estado)) {
        if (params.lanzarEnRechazo && (comp.estado === 'RECHAZADA' || comp.estado === 'ERROR' || comp.estado === 'ERROR_FIRMA')) {
          throw new EmiteError({
            message: comp.mensaje_sri || `Comprobante en estado terminal ${comp.estado}`,
            status: 200,
            errorCode: `SRI_${comp.estado}`,
            detail: comp.mensaje_sri ?? comp.estado,
            rawBody: comp,
          });
        }
        return comp;
      }

      const transcurrido = Date.now() - inicio;
      if (transcurrido >= timeoutMs) {
        throw new EmiteTimeoutError({
          message: `El comprobante ${String(idOClave)} continuo en estado '${comp.estado}' tras ${timeoutMs}ms de espera.`,
          errorCode: 'AUTHORIZATION_TIMEOUT',
          rawBody: comp,
        });
      }

      const restante = timeoutMs - transcurrido;
      await esperarMs(Math.min(intervalMs, restante), params.signal);
    }
  }
}

export class ClientesResource {
  constructor(private readonly transport: EmiteHttpTransport) {}

  crear(payload: ClienteCreate, options?: RequestOptions): EmitePromise<ClienteResponse> {
    return this.transport.request<ClienteResponse>({
      method: 'POST',
      path: '/clientes',
      body: payload,
      options,
    });
  }

  listar(params?: PaginacionParams, options?: RequestOptions): EmitePromise<ClienteResponse[]> {
    return this.transport.request<ClienteResponse[]>({
      method: 'GET',
      path: '/clientes',
      query: { skip: params?.skip, limit: params?.limit },
      options,
    });
  }

  obtener(id: number, options?: RequestOptions): EmitePromise<ClienteResponse> {
    return this.transport.request<ClienteResponse>({
      method: 'GET',
      path: `/clientes/${id}`,
      options,
    });
  }

  actualizar(id: number, payload: ClienteUpdate, options?: RequestOptions): EmitePromise<ClienteResponse> {
    return this.transport.request<ClienteResponse>({
      method: 'PUT',
      path: `/clientes/${id}`,
      body: payload,
      options,
    });
  }

  eliminar(id: number, options?: RequestOptions): EmitePromise<EliminarResponse> {
    return this.transport.request<EliminarResponse>({
      method: 'DELETE',
      path: `/clientes/${id}`,
      options,
    });
  }
}

export class ProductosResource {
  constructor(private readonly transport: EmiteHttpTransport) {}

  crear(payload: ProductoCreate, options?: RequestOptions): EmitePromise<ProductoResponse> {
    return this.transport.request<ProductoResponse>({
      method: 'POST',
      path: '/productos',
      body: payload,
      options,
    });
  }

  listar(params?: PaginacionParams, options?: RequestOptions): EmitePromise<ProductoResponse[]> {
    return this.transport.request<ProductoResponse[]>({
      method: 'GET',
      path: '/productos',
      query: { skip: params?.skip, limit: params?.limit },
      options,
    });
  }

  obtener(id: number, options?: RequestOptions): EmitePromise<ProductoResponse> {
    return this.transport.request<ProductoResponse>({
      method: 'GET',
      path: `/productos/${id}`,
      options,
    });
  }

  actualizar(id: number, payload: ProductoUpdate, options?: RequestOptions): EmitePromise<ProductoResponse> {
    return this.transport.request<ProductoResponse>({
      method: 'PUT',
      path: `/productos/${id}`,
      body: payload,
      options,
    });
  }

  eliminar(id: number, options?: RequestOptions): EmitePromise<EliminarResponse> {
    return this.transport.request<EliminarResponse>({
      method: 'DELETE',
      path: `/productos/${id}`,
      options,
    });
  }
}

export class CatalogosResource {
  constructor(private readonly transport: EmiteHttpTransport) {}

  obtener(options?: RequestOptions): EmitePromise<CatalogosResponse> {
    return this.transport.request<CatalogosResponse>({
      method: 'GET',
      path: '/catalogos',
      options,
    });
  }

  obtenerRetenciones(options?: RequestOptions): EmitePromise<CatalogosRetencionesResponse> {
    return this.transport.request<CatalogosRetencionesResponse>({
      method: 'GET',
      path: '/catalogos/retenciones',
      options,
    });
  }
}

export class CuentaResource {
  constructor(private readonly transport: EmiteHttpTransport) {}

  obtener(options?: RequestOptions): EmitePromise<CuentaResponse> {
    return this.transport.request<CuentaResponse>({
      method: 'GET',
      path: '/cuenta',
      options,
    });
  }

  /** Alias historico correspondiente a `GET /suscripcion/estado`. */
  obtenerEstadoSuscripcion(options?: RequestOptions): EmitePromise<CuentaResponse> {
    return this.transport.request<CuentaResponse>({
      method: 'GET',
      path: '/suscripcion/estado',
      options,
    });
  }
}

export class ConsultasResource {
  constructor(private readonly transport: EmiteHttpTransport) {}

  /**
   * Consulta tributaria SRI y enriquecimiento societario Supercias (sociedades '9')
   * por RUC (13 digitos) o cedula (10 digitos, `cobertura_parcial: true`).
   */
  identificacion(numero: string, options?: RequestOptions): EmitePromise<ConsultaIdentificacionResponse> {
    return this.transport.request<ConsultaIdentificacionResponse>({
      method: 'GET',
      path: `/consultas/identificacion/${encodeURIComponent(String(numero).trim())}`,
      options,
    });
  }
}

/**
 * Cliente oficial de la API B2B de Facturacion Electronica SRI Ecuador de EMITE.EC.
 * Compatible con Node.js 18+, Bun, Deno, Next.js y Cloudflare Workers (cero dependencias de runtime).
 */
export class EmiteClient {
  private readonly transport: EmiteHttpTransport;

  readonly facturas: RecursoEmision<FacturaCreate>;
  readonly liquidaciones: RecursoEmision<LiquidacionCompraCreate>;
  readonly notasCredito: RecursoEmision<NotaCreditoCreate>;
  readonly notasDebito: RecursoEmision<NotaDebitoCreate>;
  readonly guiasRemision: RecursoEmision<GuiaRemisionCreate>;
  readonly retenciones: RecursoEmision<RetencionCreate>;
  readonly comprobantes: ComprobantesResource;
  readonly clientes: ClientesResource;
  readonly productos: ProductosResource;
  readonly catalogos: CatalogosResource;
  readonly cuenta: CuentaResource;
  readonly consultas: ConsultasResource;

  constructor(options: EmiteClientOptions) {
    this.transport = new EmiteHttpTransport(options);
    this.facturas = new RecursoEmision<FacturaCreate>(this.transport, '/comprobantes/factura');
    this.liquidaciones = new RecursoEmision<LiquidacionCompraCreate>(
      this.transport,
      '/comprobantes/liquidacion-compra'
    );
    this.notasCredito = new RecursoEmision<NotaCreditoCreate>(this.transport, '/comprobantes/nota-credito');
    this.notasDebito = new RecursoEmision<NotaDebitoCreate>(this.transport, '/comprobantes/nota-debito');
    this.guiasRemision = new RecursoEmision<GuiaRemisionCreate>(this.transport, '/comprobantes/guia-remision');
    this.retenciones = new RecursoEmision<RetencionCreate>(this.transport, '/comprobantes/retencion');
    this.comprobantes = new ComprobantesResource(this.transport);
    this.clientes = new ClientesResource(this.transport);
    this.productos = new ProductosResource(this.transport);
    this.catalogos = new CatalogosResource(this.transport);
    this.cuenta = new CuentaResource(this.transport);
    this.consultas = new ConsultasResource(this.transport);
  }

  /** Ultimos headers `X-RateLimit-*` recibidos por esta instancia del cliente. */
  get lastRateLimit(): RateLimitInfo | undefined {
    return this.transport.lastRateLimit;
  }

  /** Ultimo `X-Request-ID` recibido por esta instancia del cliente. */
  get lastRequestId(): string | undefined {
    return this.transport.lastRequestId;
  }
}
