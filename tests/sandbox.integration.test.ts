import { describe, expect, it } from 'vitest';
import { EmiteClient } from '../src/index.js';

const SANDBOX_API_KEY = process.env.EMITE_SANDBOX_API_KEY;
const SANDBOX_BASE_URL = process.env.EMITE_SANDBOX_BASE_URL ?? 'https://api.emite.ec/api/v1/b2b';

describe.skipIf(!SANDBOX_API_KEY)('Integracion opcional en vivo contra Sandbox SRI (ambiente: 1)', () => {
  const client = new EmiteClient({
    apiKey: SANDBOX_API_KEY ?? 'placeholder',
    ambiente: 1,
    baseUrl: SANDBOX_BASE_URL,
  });

  it('consulta /cuenta en el sandbox de EMITE', async () => {
    const cuenta = await client.cuenta.obtener();
    expect(cuenta.empresa.ruc).toMatch(/^\d{13}$/);
    expect(cuenta.limites.api_habilitada).toBe(true);
  });
});
