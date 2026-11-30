import type { AddressInfo } from 'node:net';
import {
  Controller,
  Get,
  type INestApplication,
  Req,
  Res,
  Version,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { configureApp } from '../../configure-app';
import {
  computeEtag,
  ifNoneMatchMatches,
  sendContent,
} from './content-response';

const DTO = { items: [{ id: 'a' }] };

@Controller()
class ContentProbeController {
  @Version('1')
  @Get('content-probe')
  probe(@Req() req: Request, @Res() res: Response): void {
    sendContent(req, res, DTO);
  }
}

describe('computeEtag', () => {
  it('is a quoted 43-char base64url sha256 and depends on version and body', () => {
    const etag = computeEtag('1', '{"a":1}');

    expect(etag).toMatch(/^"[A-Za-z0-9_-]{43}"$/);
    expect(computeEtag('1', '{"a":1}')).toBe(etag);
    expect(computeEtag('2', '{"a":1}')).not.toBe(etag);
    expect(computeEtag('1', '{"a":2}')).not.toBe(etag);
  });
});

describe('ifNoneMatchMatches', () => {
  const etag = '"abc"';

  it.each([
    ['"abc"'],
    ['W/"abc"'],
    ['"x", "abc"'],
    ['"x" ,W/"abc" , "y"'],
    ['*'],
  ])('matches %s', (header) => {
    expect(ifNoneMatchMatches(header, etag)).toBe(true);
  });

  it.each([
    [undefined],
    [''],
    ['"abd"'],
    ['abc'],
    ['"abc'],
    ['W/'],
  ])('does not match %s', (header) => {
    expect(ifNoneMatchMatches(header, etag)).toBe(false);
  });

  it('caps the header at 2048 characters', () => {
    const padding = `"${'x'.repeat(2048)}"`;
    expect(ifNoneMatchMatches(`${padding},"abc"`, etag)).toBe(false);
    expect(ifNoneMatchMatches(`${'"x",'.repeat(2)}"abc"`, etag)).toBe(true);
  });

  it('caps the list at 32 entries', () => {
    const filler = Array.from({ length: 31 }, () => '"x"');
    expect(ifNoneMatchMatches([...filler, etag].join(','), etag)).toBe(true);
    expect(ifNoneMatchMatches([...filler, '"y"', etag].join(','), etag)).toBe(
      false,
    );
    expect(ifNoneMatchMatches([...filler, '"y"', '*'].join(','), etag)).toBe(
      false,
    );
  });
});

describe('sendContent (production configureApp chain)', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ContentProbeController],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 200 with a strong ETag, cache headers and the JSON body', async () => {
    const res = await fetch(`${base}/content-probe`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(DTO);
    expect(res.headers.get('etag')).toBe(computeEtag('1', JSON.stringify(DTO)));
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(res.headers.get('content-type')).toBe(
      'application/json; charset=utf-8',
    );
    expect(res.headers.get('x-api-version')).toBe('1');
    expect(res.headers.get('vary')).toMatch(/X-API-Version/i);
  });

  it('answers 304 without body or content type on a matching If-None-Match', async () => {
    const first = await fetch(`${base}/content-probe`);
    const etag = first.headers.get('etag') as string;

    for (const header of [etag, `W/${etag}`, `"zzz", ${etag}`, '*']) {
      const res = await fetch(`${base}/content-probe`, {
        headers: { 'If-None-Match': header },
      });
      expect(res.status).toBe(304);
      expect(await res.text()).toBe('');
      expect(res.headers.get('etag')).toBe(etag);
      expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    }
  });

  it('answers 200 on a non-matching or oversized If-None-Match', async () => {
    for (const header of ['"nope"', `"${'x'.repeat(3000)}"`]) {
      const res = await fetch(`${base}/content-probe`, {
        headers: { 'If-None-Match': header },
      });
      expect(res.status).toBe(200);
    }
  });

  it('serves HEAD with the GET headers and no body', async () => {
    const get = await fetch(`${base}/content-probe`);
    const head = await fetch(`${base}/content-probe`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
    expect(head.headers.get('content-length')).toBe(
      get.headers.get('content-length'),
    );
  });
});
