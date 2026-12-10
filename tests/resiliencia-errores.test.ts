import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EmiteAuthError,
  EmiteClient,
  type EmiteError,
  EmiteIdempotencyError,
  EmiteNetworkError,
  EmiteNotFoundError,
  EmiteRateLimitError,
  EmiteServerError,
  EmiteTimeoutError,
  EmiteValidationError,
} from '../src/index.js';

const PAYLOAD_BASE = {
  cliente: { identificacion: '9999999999999' },
  detalles: [{ descripcion: 'Cafe pasado', cantidad: 1, precio_con_iva: 2.5 }],
};

describe('Resiliencia HTTP, errores tipados, binarios y polling', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('mapea codigos HTTP a subclases concretas de EmiteError con errorCode y requestId', async () => {
    const casos: Array<{
      status: number;
      body: unknown;
      clase: new (params: never) => EmiteError;
      expectedCode: string;
    }> = [
      {
        status: 401,
        body: { detail: 'API Key invalida', error_code: 'UNAUTHORIZED_API_KEY', request_id: 'req-401' },
        clase: EmiteAuthError as never,
        expectedCode: 'UNAUTHORIZED_API_KEY',
      },
      {
        status: 403,
        body: { detail: 'Plan sin API', error_code: 'PLAN_API_DISABLED', request_id: 'req-403' },
        clase: EmiteAuthError as never,
        expectedCode: 'PLAN_API_DISABLED',
      },
      {
        status: 404,
        body: { detail: 'Comprobante no encontrado', error_code: 'DOCUMENT_NOT_FOUND', request_id: 'req-404' },
        clase: EmiteNotFoundError as never,
        expectedCode: 'DOCUMENT_NOT_FOUND',
      },
      {
        status: 409,
        body: { detail: 'Payload distinto', error_code: 'IDEMPOTENCY_PAYLOAD_MISMATCH', request_id: 'req-409' },
        clase: EmiteIdempotencyError as never,
        expectedCode: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
      },
      {
        status: 422,
        body: { detail: [{ loc: ['body', 'cliente'], msg: 'Campo requerido', type: 'missing' }], error_code: 'VALIDATION_ERROR' },
        clase: EmiteValidationError as never,
        expectedCode: 'VALIDATION_ERROR',
      },
      {
        status: 429,
        body: { detail: 'Limite superado', error_code: 'RATE_LIMIT_EXCEEDED', request_id: 'req-429' },
        clase: EmiteRateLimitError as never,
        expectedCode: 'RATE_LIMIT_EXCEEDED',
      },
      {
        status: 500,
        body: { detail: 'Error interno', error_code: 'INTERNAL_ERROR', request_id: 'req-500' },
        clase: EmiteServerError as never,
        expectedCode: 'INTERNAL_ERROR',
      },
    ];

    for (const c of casos) {
      const client = new EmiteClient({
        apiKey: '1.test',
        maxRetries: 0,
        fetch: async () =>
          new Response(JSON.stringify(c.body), {
            status: c.status,
            headers: {
              'Retry-After': '12',
              'X-RateLimit-Limit': '60',
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Reset': '1796904100',
            },
          }),
      });

      await expect(client.comprobantes.obtener(999)).rejects.toBeInstanceOf(c.clase);
      try {
        await client.comprobantes.obtener(999);
      } catch (err) {
        const typed = err as EmiteError;
        expect(typed.errorCode).toBe(c.expectedCode);
        expect(typed.status).toBe(c.status);
        if (err instanceof EmiteRateLimitError) {
          expect(err.retryAfterSeconds).toBe(12);
          expect(err.rateLimit?.remaining).toBe(0);
        }
      }
    }
  });

  it('reintenta ante 429 respetando Retry-After y reutiliza exactamente la misma Idempotency-Key', async () => {
    vi.useFakeTimers();
    const keys: Array<string | null> = [];
    let intento = 0;

    const client = new EmiteClient({
      apiKey: '1.test',
      maxRetries: 2,
      autoIdempotency: true,
      fetch: async (_url, init) => {
        intento += 1;
        keys.push(new Headers(init?.headers).get('Idempotency-Key'));
        if (intento === 1) {
          return new Response(
            JSON.stringify({ detail: 'Rate limit', error_code: 'RATE_LIMIT_EXCEEDED' }),
            { status: 429, headers: { 'Retry-After': '1' } }
          );
        }
        return new Response(JSON.stringify({ id: 50, estado: 'GENERADA' }), { status: 200 });
      },
    });

    const promesa = client.facturas.emitir(PAYLOAD_BASE).withResponse();
    await vi.advanceTimersByTimeAsync(500);
    expect(intento).toBe(1);
    await vi.advanceTimersByTimeAsync(600);
    const { data: res } = await promesa;

    expect(res.id).toBe(50);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toBeTruthy();
  });

  it('NO reintenta un POST si autoIdempotency es false y no hay idempotencyKey', async () => {
    let llamadas = 0;
    const client = new EmiteClient({
      apiKey: '1.test',
      maxRetries: 3,
      autoIdempotency: false,
      fetch: async () => {
        llamadas += 1;
        return new Response(JSON.stringify({ detail: 'Service Unavailable' }), { status: 503 });
      },
    });

    await expect(client.facturas.emitir(PAYLOAD_BASE)).rejects.toBeInstanceOf(EmiteServerError);
    expect(llamadas).toBe(1);
  });

  it('maneja errores de red y AbortSignal correctamente', async () => {
    const clientRed = new EmiteClient({
      apiKey: '1.test',
      maxRetries: 0,
      fetch: async () => {
        throw new TypeError('connect ECONNREFUSED');
      },
    });
    await expect(clientRed.cuenta.obtener()).rejects.toBeInstanceOf(EmiteNetworkError);

    const ac = new AbortController();
    const clientAbort = new EmiteClient({
      apiKey: '1.test',
      fetch: async (_url, init) => {
        if (init?.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        return new Response('{}', { status: 200 });
      },
    });
    ac.abort();
    await expect(clientAbort.cuenta.obtener({ signal: ac.signal })).rejects.toBeInstanceOf(EmiteNetworkError);
  });

  it('descarga XML UTF-8 y RIDE PDF en formatos a4, 80mm y 58mm validando Accept', async () => {
    const vistos: Array<{ path: string; search: string; accept: string | null }> = [];
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

    const client = new EmiteClient({
      apiKey: '1.test',
      fetch: async (input, init) => {
        const u = new URL(String(input));
        const accept = new Headers(init?.headers).get('Accept');
        vistos.push({ path: u.pathname, search: u.search, accept });
        if (u.pathname.endsWith('/xml')) {
          return new Response('<autorizacion><estado>AUTORIZADO</estado></autorizacion>', { status: 200 });
        }
        return new Response(pdfBytes, { status: 200 });
      },
    });

    const xml = await client.comprobantes.descargarXml(77);
    const rideA4 = await client.comprobantes.descargarRide(77, { formato: 'a4' });
    const ride80 = await client.comprobantes.descargarRide(77, { formato: '80mm' });
    const ride58 = await client.comprobantes.descargarRide(77, { formato: '58mm' });

    expect(xml).toContain('<estado>AUTORIZADO</estado>');
    expect(rideA4).toBeInstanceOf(Uint8Array);
    expect(Array.from(ride80)).toEqual([0x25, 0x50, 0x44, 0x46]);
    expect(Array.from(ride58)).toEqual([0x25, 0x50, 0x44, 0x46]);
    expect(vistos).toEqual([
      { path: '/api/v1/b2b/comprobantes/77/xml', search: '', accept: 'application/xml, text/xml' },
      { path: '/api/v1/b2b/comprobantes/77/ride', search: '?formato=a4', accept: 'application/pdf' },
      { path: '/api/v1/b2b/comprobantes/77/ride', search: '?formato=80mm', accept: 'application/pdf' },
      { path: '/api/v1/b2b/comprobantes/77/ride', search: '?formato=58mm', accept: 'application/pdf' },
    ]);
  });

  it('esperarAutorizacion cubre exito AUTORIZADA, rechazo SRI y timeout', async () => {
    let paso = 0;
    const clientOk = new EmiteClient({
      apiKey: '1.test',
      fetch: async () => {
        paso += 1;
        const estado = paso < 2 ? 'RECIBIDA' : 'AUTORIZADA';
        return new Response(JSON.stringify({ id: 90, estado, numero_autorizacion: '123456' }), { status: 200 });
      },
    });

    const autorizado = await clientOk.comprobantes.esperarAutorizacion(90, {
      timeoutMs: 2000,
      intervalMs: 100,
    });
    expect(autorizado.estado).toBe('AUTORIZADA');

    const clientRechazo = new EmiteClient({
      apiKey: '1.test',
      fetch: async () =>
        new Response(JSON.stringify({ id: 91, estado: 'RECHAZADA', mensaje_sri: 'ERROR 43 CLAVE REGISTRADA' }), {
          status: 200,
        }),
    });
    const rechazado = await clientRechazo.comprobantes.esperarAutorizacion(91, { timeoutMs: 500, intervalMs: 100 });
    expect(rechazado.estado).toBe('RECHAZADA');
    await expect(
      clientRechazo.comprobantes.esperarAutorizacion(91, { timeoutMs: 500, intervalMs: 100, lanzarEnRechazo: true })
    ).rejects.toThrow('ERROR 43 CLAVE REGISTRADA');

    const clientTimeout = new EmiteClient({
      apiKey: '1.test',
      fetch: async () => new Response(JSON.stringify({ id: 92, estado: 'EN PROCESAMIENTO' }), { status: 200 }),
    });
    await expect(
      clientTimeout.comprobantes.esperarAutorizacion(92, { timeoutMs: 150, intervalMs: 100 })
    ).rejects.toBeInstanceOf(EmiteTimeoutError);
  });
});
