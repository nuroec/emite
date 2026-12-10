import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sdkRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

async function run() {
  const esmMain = await import(pathToFileURL(path.join(sdkRoot, 'dist/index.mjs')).href);
  const esmWebhooks = await import(pathToFileURL(path.join(sdkRoot, 'dist/webhooks.mjs')).href);
  const esmSri = await import(pathToFileURL(path.join(sdkRoot, 'dist/sri.mjs')).href);

  assert.equal(typeof esmMain.EmiteClient, 'function');
  assert.equal(typeof esmMain.EmiteIdempotencyError, 'function');
  assert.equal(typeof esmWebhooks.verifyWebhookSignature, 'function');
  assert.equal(typeof esmWebhooks.verifyWebhookSignatureAsync, 'function');
  assert.equal(typeof esmSri.validarClaveAcceso, 'function');
  assert.equal(typeof esmSri.validarIdentificacionEcuador, 'function');

  const cjsMain = require(path.join(sdkRoot, 'dist/index.cjs'));
  const cjsWebhooks = require(path.join(sdkRoot, 'dist/webhooks.cjs'));
  const cjsSri = require(path.join(sdkRoot, 'dist/sri.cjs'));

  assert.equal(typeof cjsMain.EmiteClient, 'function');
  assert.equal(typeof cjsWebhooks.verifyWebhookSignature, 'function');
  assert.equal(typeof cjsSri.redondearSri, 'function');

  const cliente = new cjsMain.EmiteClient({
    apiKey: '1.smoke',
    fetch: async () => new Response('{}', { status: 200 }),
  });
  assert.ok(cliente.facturas && cliente.retenciones && cliente.comprobantes && cliente.consultas);
  assert.equal(cjsSri.redondearSri(1.005, 2), 1.01);

  console.log('[smoke-dist] ESM y CJS cargados correctamente para index, webhooks y sri.');
}

run().catch((err) => {
  console.error('[smoke-dist] Fallo:', err);
  process.exit(1);
});
