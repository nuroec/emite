import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EmiteClient } from '../src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sdkRoot = path.resolve(__dirname, '..');
const snapshotPath = path.join(sdkRoot, 'openapi/openapi-b2b.snapshot.json');
const repoOpenApiPath = path.resolve(sdkRoot, '../../web/public/openapi.json');

interface OpenApiSpecLike {
  servers?: Array<{ url: string }>;
  components?: {
    securitySchemes?: Record<string, { type?: string; in?: string; name?: string }>;
    schemas?: Record<string, { properties?: Record<string, { minimum?: number; maximum?: number }> }>;
  };
  paths: Record<
    string,
    Record<
      string,
      {
        parameters?: Array<{
          name?: string;
          in?: string;
          schema?: { enum?: string[]; anyOf?: Array<{ enum?: string[] }> };
        }>;
      }
    >
  >;
}

const ENDPOINTS_ESPERADOS_EN_SDK: Record<string, (client: EmiteClient) => unknown> = {
  'GET /api/v1/b2b/suscripcion/estado': (c) => c.cuenta.obtenerEstadoSuscripcion,
  'GET /api/v1/b2b/cuenta': (c) => c.cuenta.obtener,
  'GET /api/v1/b2b/catalogos': (c) => c.catalogos.obtener,
  'GET /api/v1/b2b/catalogos/retenciones': (c) => c.catalogos.obtenerRetenciones,
  'POST /api/v1/b2b/clientes': (c) => c.clientes.crear,
  'GET /api/v1/b2b/clientes': (c) => c.clientes.listar,
  'GET /api/v1/b2b/clientes/{id}': (c) => c.clientes.obtener,
  'PUT /api/v1/b2b/clientes/{id}': (c) => c.clientes.actualizar,
  'DELETE /api/v1/b2b/clientes/{id}': (c) => c.clientes.eliminar,
  'POST /api/v1/b2b/productos': (c) => c.productos.crear,
  'GET /api/v1/b2b/productos': (c) => c.productos.listar,
  'GET /api/v1/b2b/productos/{id}': (c) => c.productos.obtener,
  'PUT /api/v1/b2b/productos/{id}': (c) => c.productos.actualizar,
  'DELETE /api/v1/b2b/productos/{id}': (c) => c.productos.eliminar,
  'POST /api/v1/b2b/comprobantes/factura': (c) => c.facturas.emitir,
  'POST /api/v1/b2b/comprobantes/liquidacion-compra': (c) => c.liquidaciones.emitir,
  'POST /api/v1/b2b/comprobantes/nota-credito': (c) => c.notasCredito.emitir,
  'POST /api/v1/b2b/comprobantes/nota-debito': (c) => c.notasDebito.emitir,
  'POST /api/v1/b2b/comprobantes/guia-remision': (c) => c.guiasRemision.emitir,
  'POST /api/v1/b2b/comprobantes/retencion': (c) => c.retenciones.emitir,
  'GET /api/v1/b2b/comprobantes/consultar/{clave_acceso}': (c) => c.comprobantes.consultarValidez,
  'GET /api/v1/b2b/comprobantes': (c) => c.comprobantes.listar,
  'GET /api/v1/b2b/comprobantes/{id}': (c) => c.comprobantes.obtener,
  'DELETE /api/v1/b2b/comprobantes/{id}': (c) => c.comprobantes.eliminar,
  'GET /api/v1/b2b/comprobantes/{id}/xml': (c) => c.comprobantes.descargarXml,
  'GET /api/v1/b2b/comprobantes/{id}/pdf': (c) => c.comprobantes.descargarPdf,
  'GET /api/v1/b2b/comprobantes/{id}/ride': (c) => c.comprobantes.descargarRide,
  'POST /api/v1/b2b/comprobantes/{id}/reenviar-correo': (c) => c.comprobantes.reenviarCorreo,
  'POST /api/v1/b2b/comprobantes/{id}/enviar-whatsapp': (c) => c.comprobantes.enviarWhatsapp,
  'GET /api/v1/b2b/consultas/identificacion/{numero}': (c) => c.consultas.identificacion,
};

describe('Contrato OpenAPI B2B vs @emite-ec/sdk', () => {
  const snapshotSpec = JSON.parse(fs.readFileSync(snapshotPath, 'utf-8')) as OpenApiSpecLike;

  it('mantiene sincronizado openapi-b2b.snapshot.json con web/public/openapi.json cuando esta en monorepo', () => {
    if (!fs.existsSync(repoOpenApiPath)) {
      return;
    }
    const repoSpec = JSON.parse(fs.readFileSync(repoOpenApiPath, 'utf-8')) as OpenApiSpecLike;
    expect(snapshotSpec).toEqual(repoSpec);
  });

  it('cubre el 100% de los paths y operaciones HTTP B2B declarados en OpenAPI', () => {
    const client = new EmiteClient({
      apiKey: '1.test-secret',
      fetch: async () => new Response('{}', { status: 200 }),
    });

    const operacionesOpenApi: string[] = [];
    for (const [ruta, metodos] of Object.entries(snapshotSpec.paths)) {
      for (const metodo of Object.keys(metodos)) {
        operacionesOpenApi.push(`${metodo.toUpperCase()} ${ruta}`);
      }
    }

    expect(Object.keys(snapshotSpec.paths)).toHaveLength(23);
    expect(operacionesOpenApi).toHaveLength(30);

    for (const op of operacionesOpenApi) {
      const resolver = ENDPOINTS_ESPERADOS_EN_SDK[op];
      expect(resolver, `Falta metodo SDK para operacion ${op}`).toBeDefined();
      expect(typeof resolver?.(client)).toBe('function');
    }
  });

  it('coincide en servers, seguridad X-API-Key, Idempotency-Key y enums de formato RIDE', () => {
    expect(snapshotSpec.servers?.[0]?.url).toBe('https://api.emite.ec');
    expect(snapshotSpec.components?.securitySchemes?.ApiKeyAuth?.name).toBe('X-API-Key');

    const rideGet = snapshotSpec.paths['/api/v1/b2b/comprobantes/{id}/ride']?.get;
    const formatoParam = rideGet?.parameters?.find((p) => p.name === 'formato');
    expect(formatoParam?.schema?.enum).toEqual(['a4', '80mm', '58mm']);

    const emisiones = [
      '/api/v1/b2b/comprobantes/factura',
      '/api/v1/b2b/comprobantes/nota-credito',
      '/api/v1/b2b/comprobantes/nota-debito',
      '/api/v1/b2b/comprobantes/liquidacion-compra',
      '/api/v1/b2b/comprobantes/guia-remision',
      '/api/v1/b2b/comprobantes/retencion',
    ];
    for (const ruta of emisiones) {
      const postOp = snapshotSpec.paths[ruta]?.post;
      const idemHeader = postOp?.parameters?.find((p) => p.name === 'Idempotency-Key' && p.in === 'header');
      expect(idemHeader, `Falta parametro Idempotency-Key en ${ruta}`).toBeDefined();
    }
  });
});
