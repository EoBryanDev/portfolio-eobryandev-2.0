/** Nest injection tokens (ADR 0005). The API only ever sees KYSELY_RO. */
export const KYSELY_RO = Symbol('KYSELY_RO');
export const KYSELY_OWNER = Symbol('KYSELY_OWNER');
export const TRANSACTION_RUNNER = Symbol('TRANSACTION_RUNNER');
