import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EmiteWebhookError } from '../src/errors.js';
import {
  computeWebhookSignatureV1,
  computeWebhookSignatureV2,
  parseWebhookEvent,
  parseWebhookEventAsync,
  verifyWebhookSignature,
  verifyWebhookSignatureAsync,
} from '../src/webhooks.js';

const SECRETO = 'whsec_test_nuro_emite_2026';
const PAYLOAD_CANONICO = '{"clave_acceso":"1012202601179321286000110010010000000011234567813","comprobante_id":101,"estado":"AUTORIZADA","importe_total":11.5}';

describe('Webhooks HMAC-SHA256 y Anti-Replay (@emite-ec/sdk/webhooks)', () => {
  it('verifica firma V2 con algoritmo exacto de dispatcher.py (sync y Web Crypto async)', async () => {
    const ts = 1_796_900_000;
    const expectedHex = createHmac('sha256', SECRETO)
      .update(`${ts}.${PAYLOAD_CANONICO}`, 'utf-8')
      .digest('hex');

    const sigV2 = computeWebhookSignatureV2(PAYLOAD_CANONICO, SECRETO, ts);
    expect(sigV2).toBe(`t=${ts},v1=${expectedHex}`);

    const headersObj = {
      'X-FACTURADOR-SIGNATURE-V2': sigV2,
      'X-Facturador-Timestamp': String(ts),
      'X-Facturador-Delivery-ID': 'deliv-998',
      'X-Facturador-Event': 'factura.autorizada',
    };

    const metaSync = verifyWebhookSignature({
      payload: PAYLOAD_CANONICO,
      headers: headersObj,
      secret: SECRETO,
      nowSeconds: ts + 45,
    });
    expect(metaSync).toEqual({
      version: 'v2',
      timestamp: ts,
      deliveryId: 'deliv-998',
      event: 'factura.autorizada',
    });

    const webHeaders = new Headers({
      'x-facturador-signature-v2': sigV2,
      'x-facturador-timestamp': String(ts),
      'x-facturador-delivery-id': 'deliv-998',
      'x-facturador-event': 'factura.autorizada',
    });

    const metaAsync = await verifyWebhookSignatureAsync({
      payload: new TextEncoder().encode(PAYLOAD_CANONICO),
      headers: webHeaders,
      secret: SECRETO,
      nowSeconds: ts + 45,
    });
    expect(metaAsync).toEqual(metaSync);

    const evtSync = parseWebhookEvent(PAYLOAD_CANONICO, {
      headers: headersObj,
      secret: SECRETO,
      nowSeconds: ts + 10,
    });
    const evtAsync = await parseWebhookEventAsync(PAYLOAD_CANONICO, {
      headers: webHeaders,
      secret: SECRETO,
      nowSeconds: ts + 10,
    });

    expect(evtSync.event).toBe('factura.autorizada');
    expect(evtSync.payload.comprobante_id).toBe(101);
    expect(evtAsync.payload.estado).toBe('AUTORIZADA');
  });

  it('rechaza ataques replay expirados y timestamps futuros fuera de tolerancia', async () => {
    const ts = 1_796_900_000;
    const sigV2 = computeWebhookSignatureV2(PAYLOAD_CANONICO, SECRETO, ts);
    const headers = {
      'X-Facturador-Signature-V2': sigV2,
      'X-Facturador-Timestamp': String(ts),
    };

    // Replay expirado (600s > 300s)
    expect(() =>
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO,
        headers,
        secret: SECRETO,
        toleranceSeconds: 300,
        nowSeconds: ts + 600,
      })
    ).toThrowError(EmiteWebhookError);

    try {
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO,
        headers,
        secret: SECRETO,
        toleranceSeconds: 300,
        nowSeconds: ts + 600,
      });
    } catch (err) {
      expect((err as EmiteWebhookError).reason).toBe('TIMESTAMP_EXPIRED');
    }

    // Timestamp futuro fuera de tolerancia
    await expect(
      verifyWebhookSignatureAsync({
        payload: PAYLOAD_CANONICO,
        headers,
        secret: SECRETO,
        toleranceSeconds: 300,
        nowSeconds: ts - 450,
      })
    ).rejects.toMatchObject({ reason: 'TIMESTAMP_EXPIRED' });
  });

  it('rechaza payload alterado, secreto incorrecto, mismatch de timestamp y cabecera faltante', () => {
    const ts = 1_796_900_000;
    const sigV2 = computeWebhookSignatureV2(PAYLOAD_CANONICO, SECRETO, ts);

    expect(() =>
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO.replace('11.5', '999.9'),
        headers: { 'X-Facturador-Signature-V2': sigV2 },
        secret: SECRETO,
        nowSeconds: ts,
      })
    ).toThrowError(/no coincide/i);

    expect(() =>
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO,
        headers: { 'X-Facturador-Signature-V2': sigV2 },
        secret: 'otro_secreto',
        nowSeconds: ts,
      })
    ).toThrowError(/no coincide/i);

    expect(() =>
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO,
        headers: { 'X-Facturador-Signature-V2': sigV2, 'X-Facturador-Timestamp': String(ts + 1) },
        secret: SECRETO,
        nowSeconds: ts,
      })
    ).toThrowError(EmiteWebhookError);

    expect(() =>
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO,
        headers: {},
        secret: SECRETO,
      })
    ).toThrowError(/X-Facturador-Signature-V2/);
  });

  it('soporta firma legacy V1 unicamente cuando allowLegacyV1 es true', async () => {
    const sigV1 = computeWebhookSignatureV1(PAYLOAD_CANONICO, SECRETO);

    expect(() =>
      verifyWebhookSignature({
        payload: PAYLOAD_CANONICO,
        headers: { 'X-Facturador-Signature': sigV1 },
        secret: SECRETO,
      })
    ).toThrowError(/X-Facturador-Signature-V2/);

    const metaV1 = await verifyWebhookSignatureAsync({
      payload: PAYLOAD_CANONICO,
      headers: { 'X-Facturador-Signature': sigV1, 'X-Facturador-Event': 'nota_credito.autorizada' },
      secret: SECRETO,
      allowLegacyV1: true,
    });
    expect(metaV1.version).toBe('v1');
    expect(metaV1.event).toBe('nota_credito.autorizada');
  });
});
