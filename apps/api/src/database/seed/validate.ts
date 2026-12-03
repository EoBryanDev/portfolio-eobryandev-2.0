import type { ISeedContext, IViolation } from './types';

/** Rule name, or undefined when the value is acceptable. Never includes the value. */
export type TRule = string | undefined;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const IMAGE_KEY =
  /^[a-z0-9-]+\/[a-z0-9-]+\.[0-9a-f]{8}\.(webp|avif|png|jpe?g)$/;
const HTML_LIKE = /<[A-Za-z/!?]/;
const CONTROL_NOT_NEWLINE = /[^\P{Cc}\n]/u;
// Any Unicode format character (bidi overrides, ZWSP, ZWJ, BOM, soft hyphen). EOB-336: no seed text
// uses emoji ZWJ sequences, so U+200D has no exception; add one (ZWJ only between emoji) if that changes.
const FORMAT_CHAR = /\p{Cf}/u;
const WHITESPACE = /\s/u;
const ISO_MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])-01$/;
const MAX_URL_LENGTH = 1024;

function length(value: string): number {
  return [...value].length;
}

export function slugRule(value: unknown, ctx: ISeedContext): TRule {
  if (typeof value !== 'string' || !SLUG.test(value) || value.length > 80) {
    return 'slug-format';
  }
  if (ctx.profile === 'production' && value.startsWith('dev-')) {
    return 'dev-slug-in-production';
  }
  return undefined;
}

/** Plain text: NFC, no HTML-like, no control (except \n), no Unicode format (Cf) characters. */
export function textRule(value: unknown, min: number, max: number): TRule {
  if (typeof value !== 'string') return 'type-string';
  const size = length(value);
  if (size < min || size > max) return `length-${min}-${max}`;
  if (value.normalize('NFC') !== value) return 'nfc';
  if (CONTROL_NOT_NEWLINE.test(value)) return 'control-character';
  if (FORMAT_CHAR.test(value)) return 'format-character';
  if (HTML_LIKE.test(value)) return 'html-like';
  return undefined;
}

export function nullableTextRule(value: unknown, max: number, min = 1): TRule {
  if (value === null) return undefined;
  if (value === '') return 'empty-string-use-null';
  return textRule(value, min, max);
}

export function listRule(
  value: unknown,
  maxItems: number,
  maxItemLength: number,
): TRule {
  if (!Array.isArray(value)) return 'type-array';
  if (value.length > maxItems) return `items-max-${maxItems}`;
  for (const item of value) {
    const rule = textRule(item, 1, maxItemLength);
    if (rule) return `item-${rule}`;
  }
  return undefined;
}

/** `null` or an absolute https URL without credentials or whitespace. */
export function linkRule(value: unknown): TRule {
  if (value === null) return undefined;
  if (value === '') return 'empty-string-use-null';
  if (typeof value !== 'string') return 'type-string';
  if (value.length > MAX_URL_LENGTH) return 'url-too-long';
  if (WHITESPACE.test(value) || CONTROL_NOT_NEWLINE.test(value)) {
    return 'url-whitespace-or-control';
  }
  if (FORMAT_CHAR.test(value)) return 'format-character';
  if (!value.startsWith('https://')) return 'url-not-https';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'url-invalid';
  }
  if (parsed.protocol !== 'https:' || parsed.hostname === '') {
    return 'url-not-https';
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return 'url-credentials';
  }
  return undefined;
}

export function imageUrlRule(value: string, base: string): TRule {
  if (value.length > MAX_URL_LENGTH) return 'url-too-long';
  if (!value.startsWith(base)) return 'image-prefix';
  const key = value.slice(base.length);
  if (!IMAGE_KEY.test(key)) return 'image-key';
  return undefined;
}

export function sortOrderRule(orders: readonly unknown[]): TRule {
  const sorted = orders.every((order) => Number.isInteger(order))
    ? [...(orders as number[])].sort((a, b) => a - b)
    : undefined;
  if (!sorted) return 'sort-order-integer';
  return sorted.every((order, index) => order === index + 1)
    ? undefined
    : 'sort-order-contiguous-from-1';
}

export function monthRule(value: unknown): TRule {
  if (typeof value !== 'string' || !ISO_MONTH.test(value)) return 'month-date';
  return undefined;
}

export function integerRule(value: unknown, min: number): TRule {
  return Number.isInteger(value) && (value as number) >= min
    ? undefined
    : 'integer-range';
}

export class ViolationCollector {
  readonly violations: IViolation[] = [];

  constructor(private readonly table: string) {}

  check(key: string, field: string, rule: TRule): void {
    if (rule) this.violations.push({ table: this.table, key, field, rule });
  }
}

/** Image group (all four fields or none) shared by profiles and projects. */
export function checkImage(
  out: ViolationCollector,
  key: string,
  row: {
    image_url: string | null;
    image_alt: string | null;
    image_width: number | null;
    image_height: number | null;
  },
  ctx: ISeedContext,
): void {
  const fields = [
    row.image_url,
    row.image_alt,
    row.image_width,
    row.image_height,
  ];
  const present = fields.filter((value) => value !== null).length;
  if (present === 0) return;
  if (present !== 4) {
    out.check(key, 'image', 'image-all-or-none');
    return;
  }
  out.check(
    key,
    'image_url',
    typeof row.image_url === 'string'
      ? imageUrlRule(row.image_url, ctx.assetsBaseUrl)
      : 'type-string',
  );
  out.check(key, 'image_alt', nullableTextRule(row.image_alt, 200));
  out.check(key, 'image_width', integerRule(row.image_width, 1));
  out.check(key, 'image_height', integerRule(row.image_height, 1));
}

export function checkDuplicateKeys(
  out: ViolationCollector,
  keys: readonly string[],
): void {
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) out.check(key, 'key', 'duplicate-key');
    seen.add(key);
  }
}

/** Key safe to print: a well-formed slug, otherwise the row position (never the raw value). */
export function safeKey(value: unknown, index: number): string {
  return typeof value === 'string' && SLUG.test(value) && value.length <= 80
    ? value
    : `#${index + 1}`;
}
