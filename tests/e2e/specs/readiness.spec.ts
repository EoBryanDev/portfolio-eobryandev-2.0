import { expect, test } from '@playwright/test';

test('home page responds 200', async ({ request }) => {
  const res = await request.get('/');
  expect(res.status()).toBe(200);
});

test('/readyz responds 200', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'ephemeral', 'ephemeral only');
  const res = await request.get('/readyz');
  expect(res.status()).toBe(200);
});
