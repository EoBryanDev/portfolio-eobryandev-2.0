import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

// Same approach as apps/api/src/testing/contract.ts (EOB-214): ajv over the
// components of docs/api/openapi.yaml. Kept local so e2e does not import app code.
const OPENAPI_PATH = resolve(__dirname, '../../../docs/api/openapi.yaml');
const ROOT_ID = 'openapi';

const document = parse(readFileSync(OPENAPI_PATH, 'utf8')) as object;
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema({ $id: ROOT_ID, ...document }, ROOT_ID);

/** Throws with the ajv errors when body does not match `#/components/schemas/<name>`. */
export function expectValid(name: string, body: unknown): void {
  const validate = ajv.getSchema(`${ROOT_ID}#/components/schemas/${name}`);
  if (!validate) throw new Error(`Schema ${name} not found in openapi.yaml`);
  if (!validate(body)) {
    throw new Error(
      `Body invalid against ${name}: ${JSON.stringify(validate.errors)}`,
    );
  }
}
