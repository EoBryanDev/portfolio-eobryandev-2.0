/**
 * Thrown when a content payload does not match the v1 contract. Carries the schema
 * name and the JSON path only: never the offending value (it may be untrusted).
 */
export class ContentSchemaError extends Error {
  readonly schema: string;
  readonly path: string;

  constructor(schema: string, path: string, reason: string) {
    super(`Invalid ${schema} at ${path}: ${reason}`);
    this.name = 'ContentSchemaError';
    this.schema = schema;
    this.path = path;
  }
}
