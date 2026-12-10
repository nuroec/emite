import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sdkRoot = path.resolve(__dirname, '..');
const repoOpenApi = path.resolve(sdkRoot, '../../web/public/openapi.json');
const localSnapshot = path.join(sdkRoot, 'openapi/openapi-b2b.snapshot.json');
const generatedTypes = path.join(sdkRoot, 'src/types/openapi.generated.ts');

async function main() {
  let rawSpec;
  if (fs.existsSync(repoOpenApi)) {
    rawSpec = fs.readFileSync(repoOpenApi, 'utf-8');
    console.log(`[sync-openapi] Usando especificacion local verificada: ${repoOpenApi}`);
  } else {
    const url = process.env.EMITE_OPENAPI_URL || 'https://api.emite.ec/openapi-b2b.json';
    console.log(`[sync-openapi] Descargando especificacion desde ${url}`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`No se pudo descargar OpenAPI (${res.status})`);
    }
    rawSpec = await res.text();
  }

  const parsed = JSON.parse(rawSpec);
  fs.mkdirSync(path.dirname(localSnapshot), { recursive: true });
  fs.writeFileSync(localSnapshot, JSON.stringify(parsed, null, 2) + '\n', 'utf-8');

  const binPath = path.join(sdkRoot, 'node_modules/.bin/openapi-typescript');
  execFileSync(binPath, [localSnapshot, '-o', generatedTypes], { stdio: 'inherit' });
  console.log(`[sync-openapi] Snapshot y tipos regenerados en ${generatedTypes}`);
}

main().catch((err) => {
  console.error('[sync-openapi] Error:', err);
  process.exit(1);
});
