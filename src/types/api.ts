import type { components } from './openapi.generated.js';

export type { components, operations, paths } from './openapi.generated.js';

/** Ambiente SRI: 1 = Pruebas (certificacion gratuita), 2 = Produccion. */
export type AmbienteSri = 1 | 2;

/** Formato de impresion del RIDE PDF soportado por EMITE. */
export type FormatoRide = 'a4' | '80mm' | '58mm';

/** Porcentaje o condicion de IVA soportada por EMITE y SRI. */
export type ImpuestoPorcentajeSri = '15' | '5' | '12' | '0' | 'NO_OBJETO' | 'EXENTO' | (string & {});

/** Tipo de identificacion SRI Ecuador. */
export type TipoIdentificacionSri = '04' | '05' | '06' | '07' | '08' | (string & {});

/** Codigo de tipo de comprobante electronico soportado (`codDoc` SRI). */
export type TipoComprobanteSri = '01' | '03' | '04' | '05' | '06' | '07' | (string & {});

/** Estados reales del ciclo de vida de un comprobante en EMITE. */
export type ComprobanteEstado =
  | 'GENERADA'
  | 'GENERANDO_XML'
  | 'FIRMADO'
  | 'RECIBIDA'
  | 'EN PROCESAMIENTO'
  | 'AUTORIZADA'
  | 'RECHAZADA'
  | 'TIMEOUT_SRI'
  | 'ERROR'
  | 'ERROR_FIRMA'
  | 'ANULADA'
  | (string & {});

/** Campo adicional clave-valor impreso en `infoAdicional` y RIDE (maximo 15). */
export interface CampoAdicional {
  nombre: string;
  valor: string;
}

/** Elemento de impuesto resumido en la respuesta de un comprobante. */
export interface ImpuestoResumen {
  codigo?: string;
  codigo_porcentaje?: string;
  tarifa?: number | string;
  base_imponible?: number | string;
  valor?: number | string;
  [clave: string]: unknown;
}

/** Pago registrado en la respuesta de un comprobante. */
export interface PagoResumen {
  forma_pago: string;
  total: number | string;
  plazo?: number | string | null;
  unidad_tiempo?: string | null;
}

/** Referencia resumida de una Nota de Credito vinculada a una factura. */
export interface NotaCreditoRelacionada {
  id?: number;
  secuencial?: string;
  clave_acceso?: string | null;
  estado?: string;
  importe_total?: string | number;
  motivo?: string | null;
}

/** Helper para alinear tipos de entrada OpenAPI con campos que tienen valor por defecto en Pydantic. */
type SoloRequeridos<T, K extends keyof T> = Partial<T> & Pick<T, K>;

export type ClienteB2BCreate = SoloRequeridos<components['schemas']['ClienteB2BCreate'], 'identificacion'>;
export type DetalleB2BCreate = SoloRequeridos<components['schemas']['DetalleB2BCreate'], 'descripcion'>;
export type PagoB2BCreate = SoloRequeridos<components['schemas']['PagoB2BCreate'], 'forma_pago' | 'total'>;

export type FacturaCreate = SoloRequeridos<
  Omit<components['schemas']['FacturaB2BCreate'], 'cliente' | 'detalles' | 'pagos' | 'campos_adicionales' | 'info_adicional' | 'ambiente'>,
  never
> & {
  cliente: ClienteB2BCreate;
  detalles: DetalleB2BCreate[];
  pagos?: PagoB2BCreate[] | null;
  ambiente?: AmbienteSri | null;
  campos_adicionales?: CampoAdicional[] | null;
  info_adicional?: CampoAdicional[] | null;
};

export type LiquidacionCompraCreate = SoloRequeridos<
  Omit<components['schemas']['LiquidacionCompraB2BCreate'], 'proveedor' | 'detalles' | 'pagos' | 'campos_adicionales' | 'ambiente'>,
  never
> & {
  proveedor: ClienteB2BCreate;
  detalles: DetalleB2BCreate[];
  pagos?: PagoB2BCreate[] | null;
  ambiente?: AmbienteSri | null;
  campos_adicionales?: CampoAdicional[] | null;
};

export type DetalleNotaCreditoCreate = SoloRequeridos<
  components['schemas']['DetalleNotaCreditoB2BCreate'],
  'cantidad'
>;

export type NotaCreditoCreate = SoloRequeridos<
  Omit<components['schemas']['NotaCreditoB2BCreate'], 'detalles' | 'campos_adicionales' | 'ambiente'>,
  'motivo'
> & {
  detalles?: DetalleNotaCreditoCreate[] | null;
  ambiente?: AmbienteSri | null;
  campos_adicionales?: CampoAdicional[] | null;
};

export type MotivoNotaDebitoCreate = SoloRequeridos<
  components['schemas']['MotivoNotaDebitoB2BCreate'],
  'razon' | 'valor'
>;

export type NotaDebitoCreate = SoloRequeridos<
  Omit<components['schemas']['NotaDebitoB2BCreate'], 'motivos' | 'pagos' | 'campos_adicionales' | 'ambiente'>,
  never
> & {
  motivos: MotivoNotaDebitoCreate[];
  pagos?: PagoB2BCreate[] | null;
  ambiente?: AmbienteSri | null;
  campos_adicionales?: CampoAdicional[] | null;
};

export type TransportistaGuiaCreate = components['schemas']['TransportistaB2BCreate'];
export type BienGuiaCreate = components['schemas']['BienGuiaB2BCreate'];
export type DestinatarioGuiaCreate = SoloRequeridos<
  components['schemas']['DestinatarioGuiaB2BCreate'],
  'identificacion' | 'razon_social' | 'direccion' | 'motivo_traslado' | 'bienes'
>;

export type GuiaRemisionCreate = SoloRequeridos<
  Omit<components['schemas']['GuiaRemisionB2BCreate'], 'destinatarios' | 'campos_adicionales' | 'ambiente'>,
  'direccion_partida' | 'transportista' | 'fecha_inicio_transporte' | 'fecha_fin_transporte'
> & {
  destinatarios: DestinatarioGuiaCreate[];
  ambiente?: AmbienteSri | null;
  campos_adicionales?: CampoAdicional[] | null;
};

export type SujetoRetenido = SoloRequeridos<components['schemas']['SujetoRetenidoB2B'], 'identificacion'>;
export type ImpuestoRetencionCreate = components['schemas']['ImpuestoRetencionB2BCreate'];
export type DocSustentoRetencionCreate = SoloRequeridos<
  Omit<components['schemas']['DocSustentoRetencionB2BCreate'], 'impuestos' | 'pagos' | 'retenciones'>,
  'num_doc_sustento' | 'fecha_emision'
> & {
  retenciones: ImpuestoRetencionCreate[];
  impuestos?: ImpuestoResumen[] | null;
  pagos?: PagoB2BCreate[] | null;
};

export type RetencionCreate = SoloRequeridos<
  Omit<components['schemas']['RetencionB2BCreate'], 'sujeto_retenido' | 'docs_sustento' | 'campos_adicionales' | 'ambiente'>,
  'periodo_fiscal'
> & {
  sujeto_retenido: SujetoRetenido;
  docs_sustento: DocSustentoRetencionCreate[];
  ambiente?: AmbienteSri | null;
  campos_adicionales?: CampoAdicional[] | null;
};

export type DetalleResponse = components['schemas']['DetalleResponse'];
export type ClienteCreate = SoloRequeridos<
  components['schemas']['ClienteCreate'],
  'tipo_identificacion' | 'identificacion' | 'razon_social'
>;
export type ClienteUpdate = components['schemas']['ClienteUpdate'];
export type ClienteResponse = components['schemas']['ClienteResponse'];
export type ProductoCreate = SoloRequeridos<
  components['schemas']['ProductoCreate'],
  'codigo_principal' | 'nombre' | 'precio_unitario'
>;
export type ProductoUpdate = components['schemas']['ProductoUpdate'];
export type ProductoResponse = components['schemas']['ProductoResponse'];

export type ComprobanteResponse = SoloRequeridos<
  Omit<components['schemas']['ComprobanteResponse'], 'estado' | 'impuestos_resumen' | 'pagos' | 'notas_credito_relacionadas'>,
  | 'id'
  | 'tenant_id'
  | 'cliente_id'
  | 'tipo_comprobante'
  | 'secuencial'
  | 'subtotal_sin_impuestos'
  | 'subtotal_0'
  | 'iva'
  | 'importe_total'
  | 'detalles'
  | 'created_at'
  | 'ambiente'
> & {
  estado: ComprobanteEstado;
  impuestos_resumen: ImpuestoResumen[];
  pagos?: PagoResumen[] | null;
  notas_credito_relacionadas?: NotaCreditoRelacionada[] | null;
};

export type MensajeSri = {
  identificador?: string | number | null;
  mensaje?: string | null;
  informacion_adicional?: string | null;
  tipo?: string | null;
};

export type ConsultaValidezResponse = Omit<components['schemas']['ConsultaValidezB2BResponse'], 'mensajes_sri'> & {
  mensajes_sri: MensajeSri[];
};

export type ConsultaIdentificacionResponse = components['schemas']['ConsultaIdentificacionB2BResponse'];

export type ReenviarCorreoRequest = components['schemas']['ReenviarCorreoB2BRequest'];
export type ErrorB2BResponse = components['schemas']['ErrorB2BResponse'];

/** Respuesta 202 de `POST /comprobantes/{id}/enviar-whatsapp` (API 1.2.0). Nunca trae el telefono en claro. */
export type EnviarWhatsAppResponse = components['schemas']['EnviarWhatsAppB2BResponse'];

/** Bloque `whatsapp` de `GET /cuenta` (API 1.2.0). Sin tokens ni IDs de Meta. */
export interface CuentaWhatsApp {
  /** true si el aviso por WhatsApp se enviara en la proxima emision de produccion. */
  disponible: boolean;
  /** `SISTEMA` (numero de EMITE), `BYO` (numero propio) o null si no hay remitente usable. */
  modo?: 'SISTEMA' | 'BYO' | string | null;
  /** Mensajes disponibles por el numero de EMITE; null si es ilimitado o BYO. */
  cupo_restante?: number | null;
}

export interface ReenviarCorreoResponse {
  exito: boolean;
  email: string;
  mensaje: string;
}

export interface EliminarResponse {
  exito: boolean;
  mensaje: string;
  tiempo_procesamiento_ms?: number;
  duracion_ms?: number;
}

export interface PaginacionParams {
  skip?: number;
  limit?: number;
}

export interface DescargarRideParams {
  formato?: FormatoRide;
}

export interface ConsultarValidezParams {
  consultar_sri_en_vivo?: boolean;
}

export interface EsperarAutorizacionParams {
  /** Tiempo maximo de espera en milisegundos antes de lanzar EmiteTimeoutError (por defecto 30000). */
  timeoutMs?: number;
  /** Intervalo entre consultas en milisegundos (por defecto 1500). */
  intervalMs?: number;
  /** Senal de cancelacion opcional. */
  signal?: AbortSignal;
  /** Si true, lanza EmiteError cuando el SRI devuelve RECHAZADA o ERROR. Por defecto false (devuelve el comprobante). */
  lanzarEnRechazo?: boolean;
}

/** Respuesta de `GET /cuenta` y `GET /suscripcion/estado`. */
export interface CuentaResponse {
  empresa: {
    ruc: string;
    razon_social: string;
    nombre_comercial?: string | null;
    ambiente_sri: number;
    ambiente_sri_nombre: 'PRODUCCION' | 'PRUEBAS' | string;
    contribuyente_rimpe?: string | null;
    obligado_contabilidad: boolean;
    agente_retencion?: string | null;
  };
  suscripcion: {
    plan_codigo?: string | null;
    plan_nombre?: string | null;
    ciclo?: string | null;
    estado?: string | null;
    vence_en?: string | null;
    dias_restantes?: number | null;
    partner_codigo?: string | null;
  };
  limites: {
    comprobantes_mes_limite?: number | null;
    comprobantes_mes_usados: number;
    comprobantes_mes_restantes?: number | null;
    saldo_prepago: number;
    usuarios_limite?: number | null;
    usuarios_usados: number;
    establecimientos_limite?: number | null;
    establecimientos_usados: number;
    api_habilitada: boolean;
    api_rate_limit_rpm: number;
  };
  certificado_digital: {
    cargado: boolean;
    vigente: boolean;
    fecha_expiracion?: string | null;
    dias_restantes?: number | null;
    estado_alerta: 'NO_CARGADO' | 'EXPIRADO' | 'CRITICA' | 'PROXIMA_A_VENCER' | 'OK' | string;
  };
  /** Desde la API 1.2.0. Ausente en servidores anteriores. */
  whatsapp?: CuentaWhatsApp;
  establecimientos: Array<{
    codigo: string;
    direccion?: string | null;
    activo: boolean;
    puntos_emision: Array<{
      codigo: string;
      activo: boolean;
      proximos_secuenciales: {
        factura: string;
        nota_credito: string;
        nota_debito: string;
        retencion: string;
        guia_remision: string;
        liquidacion_compra: string;
      };
    }>;
  }>;
}

export interface CatalogoCodigoItem {
  codigo: string;
  descripcion: string;
}

export interface CatalogoRetencionItem extends CatalogoCodigoItem {
  porcentaje: number;
}

/** Respuesta de `GET /catalogos`. */
export interface CatalogosResponse {
  tipos_identificacion: CatalogoCodigoItem[];
  formas_pago: CatalogoCodigoItem[];
  porcentajes_iva: CatalogoCodigoItem[];
  tipos_comprobante: Array<{
    codigo: string;
    nombre: string;
    version_xsd: string;
  }>;
  sustentos_tributarios: CatalogoCodigoItem[];
  tipos_documento_sustento: CatalogoCodigoItem[];
  tiempo_procesamiento_ms?: number;
  duracion_ms?: number;
}

/** Respuesta de `GET /catalogos/retenciones`. */
export interface CatalogosRetencionesResponse {
  impuesto_renta: CatalogoRetencionItem[];
  impuesto_iva: CatalogoRetencionItem[];
  sustentos_tributarios: CatalogoCodigoItem[];
  tipos_documento_sustento: CatalogoCodigoItem[];
  tiempo_procesamiento_ms?: number;
  duracion_ms?: number;
}
