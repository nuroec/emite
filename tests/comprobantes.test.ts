import { describe, expect, it } from 'vitest';
import { EmiteClient, type ComprobanteResponse } from '../src/index.js';

function crearRespuestaComprobante(overrides: Partial<ComprobanteResponse> = {}): ComprobanteResponse {
  return {
    id: 101,
    tenant_id: 7,
    cliente_id: 22,
    tipo_comprobante: '01',
    secuencial: '000000001',
    establecimiento: '001',
    punto_emision: '001',
    clave_acceso: '1012202601179321286000110010010000000011234567813',
    estado: 'GENERADA',
    ambiente: 1,
    subtotal_sin_impuestos: '10.00',
    subtotal_0: '0.00',
    iva: '1.50',
    propina: '0.00',
    importe_total: '11.50',
    impuestos_resumen: [{ codigo: '2', codigo_porcentaje: '4', base_imponible: '10.00', valor: '1.50' }],
    detalles: [
      {
        id: 1,
        descripcion: 'Servicio SaaS Mensual',
        cantidad: '1.00',
        precio_unitario: '10.00',
        descuento: '0.00',
        impuesto_codigo: '2',
        impuesto_porcentaje: '15',
        impuesto_valor: '1.50',
        precio_total_sin_impuesto: '10.00',
      },
    ],
    created_at: '2026-12-10T12:00:00Z',
    ...overrides,
  };
}

describe('Emision de los 6 comprobantes y recursos B2B', () => {
  it('emite Factura JSON stateless con ambiente por defecto, Idempotency-Key automatica y metadatos', async () => {
    const capturas: Array<{ url: string; method: string; headers: Headers; body: Record<string, unknown> }> = [];
    const client = new EmiteClient({
      apiKey: '12.secreto-prueba',
      ambiente: 1,
      userAgentSuffix: 'pos-test/2.0',
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers);
        capturas.push({
          url: String(input),
          method: init?.method ?? 'GET',
          headers,
          body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
        });
        return new Response(JSON.stringify(crearRespuestaComprobante()), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Request-ID': 'req-fac-001',
            'X-RateLimit-Limit': '60',
            'X-RateLimit-Remaining': '59',
            'X-RateLimit-Reset': '1796904060',
          },
        });
      },
    });

    const { data, status, requestId, rateLimit } = await client.facturas
      .emitir({
        cliente: {
          identificacion: '1793212860001',
          tipo_identificacion: '04',
          razon_social: 'NURO S.A.S.',
          email: 'facturas@nuro.ec',
        },
        detalles: [
          {
            descripcion: 'Plan Ilimitado Anual',
            cantidad: 1,
            precio_con_iva: 11.5,
            impuesto_porcentaje: '15',
          },
        ],
        referencia_externa: 'ORD-2026-001',
        tiempo_espera_sri: 5,
      })
      .withResponse();

    expect(status).toBe(200);
    expect(data.estado).toBe('GENERADA');
    expect(requestId).toBe('req-fac-001');
    expect(rateLimit).toEqual({ limit: 60, remaining: 59, reset: 1796904060 });
    expect(client.lastRateLimit).toEqual(rateLimit);
    expect(client.lastRequestId).toBe('req-fac-001');

    const req = capturas[0];
    expect(req?.url).toBe('https://api.emite.ec/api/v1/b2b/comprobantes/factura');
    expect(req?.headers.get('X-API-Key')).toBe('12.secreto-prueba');
    expect(req?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(req?.headers.get('User-Agent')).toContain('emite-sdk-ts/1.2.0 (pos-test/2.0)');
    expect(req?.body.ambiente).toBe(1);
    expect(req?.body.referencia_externa).toBe('ORD-2026-001');
    expect(req?.body.tiempo_espera_sri).toBe(5);
  });

  it('emite los otros 5 comprobantes SRI (03, 04, 05, 06, 07) con Idempotency-Key manual', async () => {
    const rutas: string[] = [];
    const llaves: Array<string | null> = [];
    const client = new EmiteClient({
      apiKey: '12.secreto-prueba',
      fetch: async (input, init) => {
        rutas.push(new URL(String(input)).pathname);
        llaves.push(new Headers(init?.headers).get('Idempotency-Key'));
        return new Response(JSON.stringify(crearRespuestaComprobante({ estado: 'GENERADA' })), { status: 200 });
      },
    });

    await client.liquidaciones.emitir(
      {
        proveedor: { identificacion: '1710034065', tipo_identificacion: '05', razon_social: 'PROVEEDOR UNO' },
        detalles: [{ descripcion: 'Compra artesanal', cantidad: 1, precio_unitario: 25, impuesto_porcentaje: '0' }],
        referencia_externa: 'LIQ-1',
      },
      { idempotencyKey: 'idem-liq-1' }
    );

    await client.notasCredito.emitir(
      {
        numero_factura: '001-001-000000001',
        motivo: 'DEVOLUCION PARCIAL',
        detalles: [{ cantidad: 1, descripcion: 'Item devuelto', precio_unitario: 10 }],
        referencia_externa: 'NC-1',
      },
      { idempotencyKey: 'idem-nc-1' }
    );

    await client.notasDebito.emitir(
      {
        factura_id: 101,
        motivos: [{ razon: 'INTERESES POR MORA', valor: 5.0, tarifa: 15 }],
        referencia_externa: 'ND-1',
      },
      { idempotencyKey: 'idem-nd-1' }
    );

    await client.guiasRemision.emitir(
      {
        direccion_partida: 'Av. Quito s/n, Quito',
        fecha_inicio_transporte: '2026-12-10',
        fecha_fin_transporte: '2026-12-11',
        transportista: {
          razon_social: 'TRANSPORTES ANDINOS',
          tipo_identificacion: '04',
          identificacion: '1790016919001',
          placa: 'PBA1234',
        },
        destinatarios: [
          {
            identificacion: '1793212860001',
            razon_social: 'DESTINO S.A.',
            direccion: 'Guayaquil Norte',
            motivo_traslado: 'VENTA',
            ruta: 'Quito - Guayaquil',
            bienes: [{ codigo_interno: 'SKU-1', descripcion: 'Cajas', cantidad: 10 }],
          },
        ],
        referencia_externa: 'GR-1',
      },
      { idempotencyKey: 'idem-gr-1' }
    );

    await client.retenciones.emitir(
      {
        sujeto_retenido: { identificacion: '1793212860001', tipo_identificacion: '04', razon_social: 'PROVEEDOR S.A.' },
        periodo_fiscal: '12/2026',
        docs_sustento: [
          {
            num_doc_sustento: '001-001-000000450',
            fecha_emision: '2026-12-10',
            retenciones: [{ codigo: '1', codigo_retencion: '312', base_imponible: 100 }],
          },
        ],
        referencia_externa: 'RET-1',
      },
      { idempotencyKey: 'idem-ret-1' }
    );

    expect(rutas).toEqual([
      '/api/v1/b2b/comprobantes/liquidacion-compra',
      '/api/v1/b2b/comprobantes/nota-credito',
      '/api/v1/b2b/comprobantes/nota-debito',
      '/api/v1/b2b/comprobantes/guia-remision',
      '/api/v1/b2b/comprobantes/retencion',
    ]);
    expect(llaves).toEqual(['idem-liq-1', 'idem-nc-1', 'idem-nd-1', 'idem-gr-1', 'idem-ret-1']);
  });

  it('cubre cuenta, catalogos, clientes, productos, consulta de validez y reenvio de correo', async () => {
    const llamadas: string[] = [];
    const client = new EmiteClient({
      apiKey: '12.secreto-prueba',
      fetch: async (input, init) => {
        const u = new URL(String(input));
        llamadas.push(`${init?.method ?? 'GET'} ${u.pathname}${u.search}`);
        if (u.pathname.endsWith('/comprobantes')) {
          return new Response(JSON.stringify([crearRespuestaComprobante()]), { status: 200 });
        }
        if (u.pathname.includes('/comprobantes/consultar/')) {
          return new Response(
            JSON.stringify({
              clave_acceso: '1'.repeat(49),
              es_valido: true,
              estado_sri: 'AUTORIZADO',
              ambiente: 1,
              mensajes_sri: [],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true, exito: true }), { status: 200 });
      },
    });

    await client.cuenta.obtener();
    await client.catalogos.obtener();
    await client.catalogos.obtenerRetenciones();
    await client.clientes.listar({ skip: 0, limit: 10 });
    await client.productos.listar({ skip: 0, limit: 5 });
    await client.comprobantes.listar({ skip: 0, limit: 20 });
    await client.comprobantes.consultarValidez('1'.repeat(49), { consultar_sri_en_vivo: false });
    await client.consultas.identificacion('1793212860001');
    await client.comprobantes.reenviarCorreo(101, { email: 'contabilidad@cliente.ec' });
    await client.comprobantes.enviarWhatsapp(101);
    await client.comprobantes.anular(101);

    expect(llamadas).toEqual([
      'GET /api/v1/b2b/cuenta',
      'GET /api/v1/b2b/catalogos',
      'GET /api/v1/b2b/catalogos/retenciones',
      'GET /api/v1/b2b/clientes?skip=0&limit=10',
      'GET /api/v1/b2b/productos?skip=0&limit=5',
      'GET /api/v1/b2b/comprobantes?skip=0&limit=20',
      `GET /api/v1/b2b/comprobantes/consultar/${'1'.repeat(49)}?consultar_sri_en_vivo=false`,
      'GET /api/v1/b2b/consultas/identificacion/1793212860001',
      'POST /api/v1/b2b/comprobantes/101/reenviar-correo',
      'POST /api/v1/b2b/comprobantes/101/enviar-whatsapp',
      'DELETE /api/v1/b2b/comprobantes/101',
    ]);
  });

  it('R2 1.2.0: acepta opciones de WhatsApp, expone whatsapp_estado y reenvia con 202', async () => {
    const cuerpos: unknown[] = [];
    const client = new EmiteClient({
      apiKey: '12.secreto-prueba',
      fetch: async (input, init) => {
        const u = new URL(String(input));
        if (init?.body) cuerpos.push(JSON.parse(String(init.body)));
        if (u.pathname.endsWith('/enviar-whatsapp')) {
          return new Response(
            JSON.stringify({
              exito: true,
              mensaje_id: 7,
              estado: 'EN_COLA',
              destinatario_mascara: '+5939****4567',
              reenvios_restantes: 1,
              mensaje: 'Aviso por WhatsApp encolado para envio.',
            }),
            { status: 202 }
          );
        }
        if (u.pathname.endsWith('/cuenta')) {
          return new Response(JSON.stringify({ whatsapp: { disponible: true, modo: 'SISTEMA', cupo_restante: 10 } }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({ ...crearRespuestaComprobante(), whatsapp_estado: 'OMITIDO', whatsapp_motivo: 'OMITIDO_POR_USUARIO' }),
          { status: 200 }
        );
      },
    });

    const comp = await client.facturas.emitir({
      cliente: { identificacion: '1793212860001' },
      detalles: [{ descripcion: 'Servicio', cantidad: 1, precio_unitario: 10 }],
      enviar_whatsapp: false,
      whatsapp_telefono: '0991234567',
    });
    expect(comp.whatsapp_estado).toBe('OMITIDO');
    expect(comp.whatsapp_motivo).toBe('OMITIDO_POR_USUARIO');
    expect(cuerpos[0]).toMatchObject({ enviar_whatsapp: false, whatsapp_telefono: '0991234567' });

    const reenvio = await client.comprobantes.enviarWhatsapp(101);
    expect(reenvio.estado).toBe('EN_COLA');
    expect(reenvio.reenvios_restantes).toBe(1);

    const cuenta = await client.cuenta.obtener();
    expect(cuenta.whatsapp?.modo).toBe('SISTEMA');
  });
});
