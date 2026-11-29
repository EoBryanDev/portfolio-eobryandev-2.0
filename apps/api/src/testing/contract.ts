import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv, { type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

const OPENAPI_PATH = resolve(__dirname, '../../../../docs/api/openapi.yaml');
const ROOT_ID = 'openapi';

interface IOpenApiDocument {
  components: {
    schemas: Record<string, unknown>;
    responses: Record<string, unknown>;
  };
}

const document = parse(readFileSync(OPENAPI_PATH, 'utf8')) as IOpenApiDocument;
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema({ $id: ROOT_ID, ...document }, ROOT_ID);

/** Validator for `#/components/schemas/<name>` of docs/api/openapi.yaml. */
export function schemaValidator(name: string): ValidateFunction {
  const validate = ajv.getSchema(`${ROOT_ID}#/components/schemas/${name}`);
  if (!validate) {
    throw new Error(`Schema ${name} not found in openapi.yaml`);
  }
  return validate;
}

/** Fails the test with the ajv errors when the body does not match the schema. */
export function expectValid(name: string, body: unknown): void {
  const validate = schemaValidator(name);
  const ok = validate(body);
  if (!ok) {
    throw new Error(
      `Body invalid against ${name}: ${JSON.stringify(validate.errors)}`,
    );
  }
}

/** The response component must exist and declare the problem+json content. */
export function responseDeclaresProblem(name: string): boolean {
  const response = document.components.responses[name] as
    | { content?: Record<string, unknown> }
    | undefined;
  return Boolean(response?.content?.['application/problem+json']);
}
