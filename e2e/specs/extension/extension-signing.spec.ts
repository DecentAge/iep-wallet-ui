/**
 * Sign in and sign through the IEP Browser Wallet extension (iep-browser-wallet).
 * Runs only with EXTENSION_PATH (its built dist/). The wallet is served at
 * http://localhost:4599/wallet/ — proxied to the devnet's http://node-1 — because
 * the extension's window.iep is only injected on localhost, *.infinity-economics.io
 * and *.decentage.io.
 */
import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { TEST_ACCOUNT_1_PASSPHRASE, TEST_ACCOUNT_1_RS, TEST_ACCOUNT_1_ID } from '../../fixtures/test-accounts';
import { DEFAULT_TIMEOUT_MS } from '../../fixtures/timeouts';

const EXT = process.env.EXTENSION_PATH ?? '';
const SITE = 'http://localhost:4599';
const UPSTREAM = 'http://node-1';
const PASSWORD = 'correct horse';

const test = base.extend<{ ctx: BrowserContext; extensionId: string }>({
  // eslint-disable-next-line no-empty-pattern
  ctx: async ({}, use) => {
    const ctx = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      viewport: { width: 1440, height: 900 },
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    await ctx.route(`${SITE}/**`, async (route) => {
      const response = await route.fetch({ url: route.request().url().replace(SITE, UPSTREAM) });
      await route.fulfill({ response });
    });
    await use(ctx);
    await ctx.close();
  },
  extensionId: async ({ ctx }, use) => {
    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker');
    await use(new URL(sw.url()).host);
  },
});

test.skip(!EXT, 'EXTENSION_PATH (built iep-browser-wallet dist/) not set');

/** New extension wallet on devnet with the funded test account imported and selected. */
async function setupExtension(ctx: BrowserContext, extensionId: string): Promise<Page> {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 360, height: 600 });
  await p.goto(`chrome-extension://${extensionId}/popup.html`);
  await p.getByText('Create a new wallet').click();
  await p.getByPlaceholder(/New password/).fill(PASSWORD);
  await p.getByPlaceholder('Repeat password').fill(PASSWORD);
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.locator('ol.words [data-word]').first().waitFor();
  const words = await p.locator('ol.words [data-word]').allTextContents();
  await p.getByLabel(/I have written down/).check();
  await p.getByRole('button', { name: 'Continue' }).click();
  for (const input of await p.getByPlaceholder(/Word #/).all()) {
    const n = Number((await input.getAttribute('placeholder'))!.replace('Word #', ''));
    await input.fill(words[n - 1]);
  }
  await p.getByLabel(/I accept the/).check();
  await p.getByRole('button', { name: 'Create wallet' }).click();
  await p.locator('[data-address]').waitFor();
  await p.getByRole('button', { name: 'Advanced' }).click();
  await p.getByText('Networks & nodes').click();
  const devnet = p.locator('[data-network="devnet"]');
  await devnet.getByPlaceholder('e.g. localhost:9875').fill('localhost:9875');
  await devnet.getByRole('button', { name: 'Use this node' }).click();
  await expect(devnet.locator('.node-current')).toHaveText('http://localhost:9875/api');
  await p.getByRole('button', { name: 'Back', exact: true }).click();
  await p.locator('select').first().selectOption('devnet');
  await p.getByRole('button', { name: 'Advanced' }).click();
  await p.getByText('Import an existing passphrase').click();
  await p.getByText('I understand, import anyway').click();
  await p.getByPlaceholder('Existing passphrase').fill(TEST_ACCOUNT_1_PASSPHRASE);
  await p.getByPlaceholder('Account name (optional)').fill('Funded');
  await p.getByRole('button', { name: 'Import', exact: true }).click();
  await p.locator('.account-name').click();
  await p.locator('.accounts li', { hasText: 'Funded' }).click();
  await expect(p.locator('[data-address]')).toHaveText(TEST_ACCOUNT_1_RS);
  return p;
}

/** Runs an action in the wallet and returns the approval window it opens. */
async function approvalFor(ctx: BrowserContext, action: () => Promise<unknown>): Promise<Page> {
  const opened = ctx.waitForEvent('page', { timeout: DEFAULT_TIMEOUT_MS });
  await action();
  const w = await opened;
  await w.waitForURL(/popup\.html\?request=/);
  return w;
}

async function loginWithExtension(ctx: BrowserContext, page: Page) {
  await page.goto(`${SITE}/wallet/#/welcome`);
  const button = page.locator('.extension-login-btn');
  await expect(button).toBeVisible({ timeout: DEFAULT_TIMEOUT_MS });
  const approval = await approvalFor(ctx, () => button.click());
  await approval.locator('.connect-accounts li', { hasText: 'Funded' }).click();
  await approval.getByRole('button', { name: 'Connect' }).click();
  await page.waitForURL(/#\/(wallet\/)?dashboard\b/, { timeout: DEFAULT_TIMEOUT_MS });
  const details = await page.evaluate(() => JSON.parse(sessionStorage.getItem('account_details') ?? 'null'));
  expect(details).toMatchObject({ accountRs: TEST_ACCOUNT_1_RS, accountId: TEST_ACCOUNT_1_ID });
  expect(await page.evaluate(() => sessionStorage.getItem('account_private_key'))).toBeNull();
}

async function waitConfirmed(page: Page, id: string) {
  await expect.poll(async () => {
    const r = await page.request.get(`${UPSTREAM}/api`, { params: { requestType: 'getTransaction', transaction: id } });
    return ((await r.json()) as { confirmations?: number }).confirmations ?? 0;
  }, { timeout: 180_000, intervals: [3000] }).toBeGreaterThan(0);
}

test('sign in through the extension, send XIN signed there', async ({ ctx, extensionId }) => {
  await setupExtension(ctx, extensionId);
  const page = await ctx.newPage();
  await loginWithExtension(ctx, page);

  await page.goto(`${SITE}/wallet/#/wallet/account/send/simple`);
  await page.locator('input[name="recipientRS"]').fill('XIN-C28M-7S2E-E9X8-A9ZHF');
  await page.locator('input[name="amount"]').fill('1.5');
  await page.locator('input[name="amount"]').blur();
  const approval = await approvalFor(ctx, () => page.locator('app-send-simple .fright button.btn-gradient').click());
  await expect(approval.locator('.tx-summary')).toContainText('Payment');
  await expect(approval.locator('.tx-recipient')).toHaveText('XIN-C28M-7S2E-E9X8-A9ZHF');
  await expect(approval.locator('.tx-summary')).toContainText('1.5 XIN');
  await expect(approval.getByText('cannot fully check')).toHaveCount(0);
  await approval.getByRole('button', { name: 'Sign', exact: true }).click();

  const finish = page.locator('app-send-simple button.btn-gradient:has(i.fa-check)');
  await expect(finish).toBeEnabled({ timeout: DEFAULT_TIMEOUT_MS });
  const broadcast = page.waitForResponse((r) => r.url().includes('requestType=broadcastTransaction') || (r.request().postData() ?? '').includes('requestType=broadcastTransaction'));
  await finish.click();
  const body = await (await broadcast).json() as { transaction?: string; errorDescription?: string };
  expect(body.errorDescription).toBeUndefined();
  await waitConfirmed(page, body.transaction!);
  const tx = await (await page.request.get(`${UPSTREAM}/api`, { params: { requestType: 'getTransaction', transaction: body.transaction! } })).json();
  expect(tx).toMatchObject({ sender: TEST_ACCOUNT_1_ID, amountTQT: '150000000', recipientRS: 'XIN-C28M-7S2E-E9X8-A9ZHF' });
});

test('an alias (not fully decoded by the extension) needs the extra confirmation; a rejection stops the wallet flow', async ({ ctx, extensionId }) => {
  await setupExtension(ctx, extensionId);
  const page = await ctx.newPage();
  await loginWithExtension(ctx, page);

  const fillAlias = async (name: string) => {
    await page.goto(`${SITE}/wallet/#/dashboard`);
    await page.goto(`${SITE}/wallet/#/wallet/aliases/create-alias`);
    await page.locator('input[name="name"]').fill(name);
    await page.locator('input[name="aliaseURI"]').fill(TEST_ACCOUNT_1_RS);
    await page.locator('input[name="aliaseURI"]').blur();
  };
  const next = page.locator('button.btn-gradient:has(i.icon-next_arrow), button.btn-gradient:has-text("Next")').first();

  await fillAlias(`extrej${Date.now().toString(36)}`);
  const rejected = await approvalFor(ctx, () => next.click());
  await rejected.getByRole('button', { name: 'Reject' }).click();
  await expect(page.locator('.swal2-popup')).toContainText('rejected in the IEP Browser Wallet', { timeout: DEFAULT_TIMEOUT_MS });
  await page.locator('.swal2-confirm').click();
  await expect(page.locator('button.btn-gradient:has(i.fa-check)').first()).toBeDisabled();

  const name = `extok${Date.now().toString(36)}`;
  await fillAlias(name);
  const approval = await approvalFor(ctx, () => next.click());
  await expect(approval.getByText('cannot fully check')).toBeVisible();
  await expect(approval.locator('.tx-summary')).toContainText('Alias assignment');
  const sign = approval.getByRole('button', { name: 'Sign', exact: true });
  await expect(sign).toBeDisabled();
  await approval.getByLabel(/I started this on the site/).check();
  await sign.click();
  const finish = page.locator('button.btn-gradient:has(i.fa-check)').first();
  await expect(finish).toBeEnabled({ timeout: DEFAULT_TIMEOUT_MS });
  await finish.click();
  await expect.poll(async () => {
    const r = await page.request.get(`${UPSTREAM}/api`, { params: { requestType: 'getAlias', aliasName: name } });
    return ((await r.json()) as { accountRS?: string }).accountRS;
  }, { timeout: 180_000, intervals: [3000] }).toBe(TEST_ACCOUNT_1_RS);
});

test('a message needs encryption, which the extension cannot do: the wallet says so', async ({ ctx, extensionId }) => {
  await setupExtension(ctx, extensionId);
  const page = await ctx.newPage();
  await loginWithExtension(ctx, page);
  await page.goto(`${SITE}/wallet/#/wallet/account/send/simple`);
  await page.locator('input[name="recipientRS"]').fill('XIN-C28M-7S2E-E9X8-A9ZHF');
  await page.locator('input[name="amount"]').fill('1');
  await page.locator('app-send-simple button:has-text("private")').first().click();
  await page.locator('input[name="message"]').fill('secret note');
  await page.locator('input[name="amount"]').blur();
  await page.locator('app-send-simple .fright button.btn-gradient').click();
  await expect(page.locator('.swal2-popup')).toContainText('needs your passphrase', { timeout: DEFAULT_TIMEOUT_MS });
});

test('disconnecting the site in the extension logs the wallet out', async ({ ctx, extensionId }) => {
  const popup = await setupExtension(ctx, extensionId);
  const page = await ctx.newPage();
  await loginWithExtension(ctx, page);
  await popup.bringToFront();
  await popup.getByRole('button', { name: 'Advanced' }).click();
  await popup.getByText('Connected sites').click();
  await popup.locator('.connected-sites li', { hasText: SITE }).getByRole('button', { name: 'Disconnect' }).click();
  await page.bringToFront();
  await expect(page).toHaveURL(/#\/(wallet\/)?welcome\b/, { timeout: DEFAULT_TIMEOUT_MS });
  expect(await page.evaluate(() => sessionStorage.getItem('account_details'))).toBeNull();
});

test('logging out disconnects the site: the next login asks for the account again', async ({ ctx, extensionId }) => {
  const popup = await setupExtension(ctx, extensionId);
  const page = await ctx.newPage();
  await loginWithExtension(ctx, page);
  await page.locator('a:has(i.icon-logout)').first().click();
  await page.locator('.swal2-confirm').first().click();
  await page.waitForURL(/#\/(wallet\/)?welcome\b/, { timeout: DEFAULT_TIMEOUT_MS });
  await popup.bringToFront();
  await popup.getByRole('button', { name: 'Advanced' }).click();
  await popup.getByText('Connected sites').click();
  await expect(popup.locator('.connected-sites li', { hasText: SITE })).toHaveCount(0);
  await page.bringToFront();
  await loginWithExtension(ctx, page);
});

test('generate signature through the extension: an ieedge login challenge, confirmed explicitly, gives a token the node accepts', async ({ ctx, extensionId }) => {
  await setupExtension(ctx, extensionId);
  const page = await ctx.newPage();
  await loginWithExtension(ctx, page);
  await page.goto(`${SITE}/wallet/#/wallet/tool/generate-signature`);
  const input = page.locator('app-generate-signature input[name="input"]');
  const output = page.locator('app-generate-signature textarea[name="output"]');
  const message = `ieLogin/1 ieedge.org ieKonzept Anmelden N=E2E-${Date.now().toString(36)} bis=${Math.floor(Date.now() / 1000) + 300}`;
  await input.fill(message);
  const button = page.locator('app-generate-signature span.btn-gradient');
  await expect(button).toContainText('IEP Browser Wallet');
  const approval = await approvalFor(ctx, () => button.click());
  await expect(approval.locator('.login-domain')).toHaveText('ieedge.org');
  await expect(approval.locator('.login-foreign')).toContainText('asks you to sign a login for ieedge.org');
  const sign = approval.getByRole('button', { name: 'Sign', exact: true });
  await expect(sign).toBeDisabled();
  await approval.getByLabel(/I am logging in on ieedge.org myself/).check();
  await sign.click();
  await expect(output).toHaveValue(/^[0-9a-v]{160}$/, { timeout: DEFAULT_TIMEOUT_MS });
  const r = await page.request.post(`${UPSTREAM}/api`, { form: { requestType: 'decodeToken', token: await output.inputValue(), website: message } });
  expect(await r.json()).toMatchObject({ valid: true, accountRS: TEST_ACCOUNT_1_RS });
});
