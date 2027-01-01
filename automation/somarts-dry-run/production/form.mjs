import { ReviewBlock } from './policy.mjs';

const labels = {
  email: /^Email(?: address)?(?:\s*\*)?$/i,
  requester: /^Your name(?:\s*\*)?$/i,
  project: /^Name of Fiscally Sponsored Project(?:\s*\*)?$/i,
  payee: /^To whom should this payment be directed\?(?:\s*\*)?$/i,
  address: /^Payee['’]s Mailing Address(?:\s*\*)?$/i,
  billEmail: /^Email address of the person or entity getting paid(?:\s*\*)?$/i,
  reference: /^Invoice\s*(?:#|number)(?:\s*\*)?$/i,
  date: /^Invoice date(?:\s*\*)?$/i,
  amount: /^Expense Amount(?:\s*\*)?$/i,
  expenseAccount: /^Expense Account(?:\s*\*)?$/i,
  description: /^Expense description(?:\s*\*)?$/i,
  file: /^Upload (?:invoice|receipts|invoice or receipts)(?:\b.*)?$/i,
};

const confirmed = /^Your response has been recorded\.?$/i;

function question(page, key) {
  return page.getByRole('listitem').filter({ has: page.getByText(labels[key], { exact: true }) });
}

async function fillText(page, field, value) {
  const input = question(page, field).getByRole('textbox');
  await input.fill(value);
  if (await input.inputValue() !== value) throw new ReviewBlock(`Verify the form’s ${field} field.`);
}

async function choose(page, field, value) {
  const box = question(page, field).getByRole('listbox');
  await box.click();
  await page.getByRole('option', { name: value, exact: true }).filter({ visible: true }).click();
  if (!(await box.innerText()).includes(value)) throw new ReviewBlock(`Verify the form’s ${field} selection.`);
}

export async function verifyAccount(page, config) {
  const url = new URL(page.url());
  const expected = new URL(config.formUrl);
  if (url.origin !== expected.origin || url.pathname !== expected.pathname) {
    throw new ReviewBlock('Sign in to the approved Google account in the submission browser.');
  }
  const accountLink = page.getByRole('link', { name: /switch account/i });
  if (await accountLink.count() !== 1 || !await page.getByText(config.googleAccount, { exact: true }).filter({ visible: true }).count()) {
    throw new ReviewBlock('Confirm the shared Google account is signed in to the form.');
  }
}

export async function verifyForm(page, config) {
  await verifyAccount(page, config);
  const missing = [];
  for (const key of Object.keys(labels)) {
    if (await question(page, key).count() !== 1) missing.push(key);
  }
  if (missing.length) throw new ReviewBlock(`SOMArts form fields need review: ${missing.join(', ')}.`);
  if (await page.getByRole('button', { name: 'Submit', exact: true }).count() !== 1) {
    throw new ReviewBlock('Confirm the current form has one Submit control.');
  }
}

async function attachInvoice(page, invoice, bytes) {
  const area = question(page, 'file');
  await area.getByRole('button', { name: 'Add file', exact: true }).click();
  const browseControl = () => page.frames().map((frame) => frame.getByRole('button', { name: 'Browse', exact: true }));
  let browse;
  for (let attempt = 0; attempt < 20 && !browse; attempt += 1) {
    for (const candidate of browseControl()) {
      if (await candidate.count() === 1 && await candidate.isVisible()) { browse = candidate; break; }
    }
    if (!browse) await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (!browse) throw new ReviewBlock('Review the SOMArts file picker before continuing.');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 9000 }), browse.click()]);
  await chooser.setFiles({ name: invoice.fileName, mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
  await area.getByText(invoice.fileName, { exact: true }).waitFor({ state: 'visible', timeout: 20_000 });
}

export async function prepareForm(browser, config, storageState, invoice, pdf, { inspect = false, context = null } = {}) {
  context ??= await browser.newContext({ storageState, serviceWorkers: 'block' });
  const page = await context.newPage();
  const responsePath = new URL(config.formUrl).pathname.replace(/\/viewform$/, '/formResponse');
  let maySubmit = false;
  const trustedHost = (host) => host === 'google.com' || host.endsWith('.google.com') || host.endsWith('.gstatic.com') ||
    host.endsWith('.googleusercontent.com') || host.endsWith('.googleapis.com');
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol !== 'https:' || !trustedHost(url.hostname)) return route.abort();
    if (url.pathname.includes('/formResponse')) {
      if (!maySubmit || url.origin !== 'https://docs.google.com' || url.pathname !== responsePath ||
          route.request().method() !== 'POST') return route.abort();
      maySubmit = false;
    }
    return route.continue();
  });
  page.setDefaultTimeout(7_000);
  try {
    await page.goto(config.formUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await verifyForm(page, config);
    if (inspect) return { close: () => context.close() };

    await fillText(page, 'email', config.googleAccount);
    await fillText(page, 'requester', invoice.requester);
    await choose(page, 'project', config.project);
    await fillText(page, 'payee', invoice.payee);
    await fillText(page, 'address', invoice.address);
    await fillText(page, 'billEmail', invoice.billEmail);
    await fillText(page, 'reference', invoice.reference);
    const date = question(page, 'date').locator('input[type="date"]');
    await date.fill(invoice.invoiceDate);
    await date.press('Tab');
    if (await date.inputValue() !== invoice.invoiceDate) throw new ReviewBlock('Verify the invoice date on the form.');
    await fillText(page, 'amount', invoice.amount.toFixed(2));
    await choose(page, 'expenseAccount', config.expenseAccount);
    await fillText(page, 'description', config.expenseDescription);
    const payment = page.getByRole('radio', { name: 'Pay an Invoice', exact: true });
    await payment.click();
    if (await payment.getAttribute('aria-checked') !== 'true' && !await payment.isChecked()) {
      throw new ReviewBlock('Verify that Pay an Invoice is selected.');
    }
    await attachInvoice(page, invoice, pdf);

    const copy = page.getByRole('checkbox', { name: /send me a copy of my responses/i });
    if (await copy.count() === 1 && !await copy.isChecked()) await copy.click();
    const submitButton = page.getByRole('button', { name: 'Submit', exact: true });
    if (!await submitButton.isEnabled()) throw new ReviewBlock('Verify the form is ready after the PDF upload.');

    return {
      async submit() {
        maySubmit = true;
        try {
          await submitButton.click({ timeout: 8_000 });
          await page.getByText(confirmed, { exact: true }).waitFor({ state: 'visible', timeout: 12_000 });
        } finally {
          maySubmit = false;
        }
        const receipt = new URL(page.url());
        if (receipt.origin !== 'https://docs.google.com' || receipt.pathname !== responsePath) throw new Error('Confirmation URL changed');
        return { date: new Date().toISOString(), evidence: receipt.origin + receipt.pathname };
      },
      close: () => context.close(),
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}
