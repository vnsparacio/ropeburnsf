import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { verifyForm } from './form.mjs';

const config = {
  formUrl: 'https://docs.google.com/forms/d/e/fixture-only/viewform',
  googleAccount: 'shared-account@example.invalid',
};

const questionTitles = [
  'Email',
  'Your name',
  'Name of Fiscally Sponsored Project',
  'To whom should this payment be directed?',
  "Payee's Mailing Address. For new vendors, include a complete address.",
  'Email address of the person or entity getting paid. This invites them to Bill.com.',
  'Invoice #',
  'Invoice date',
  'Expense Amount',
  'Expense Account',
  'Expense description',
  'Upload invoice or receipts',
];

function fixture({ upload = true, responseCopy }) {
  const questions = questionTitles.map((title, index) =>
    `<li><h2>${title}</h2>${index === 11 && upload ? '<div role="button" tabindex="0">Add file</div>' : ''}</li>`);
  return `<!doctype html>
    <p><span>${config.googleAccount}</span> <a href="#switch">Switch account</a></p>
    <ul>${questions.join('')}</ul>
    <label><input type="radio" name="payment">Pay an Invoice</label>
    ${responseCopy}
    <button type="button">Submit</button>`;
}

async function inspect(browser, html, formUrl = config.formUrl) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => {
      if (route.request().url() === formUrl && route.request().method() === 'GET') {
        return route.fulfill({ contentType: 'text/html', body: html });
      }
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(formUrl);
    return await verifyForm(page, config);
  } finally {
    await context.close();
  }
}

test('preflight accepts qualified live headings and checks upload and response-copy controls', async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const automatic = await inspect(browser, fixture({ responseCopy: '<p>A copy of your responses will be emailed to you.</p>' }));
    assert.equal(automatic.responseCopy, 'automatic notice');

    const accountScopedUrl = config.formUrl.replace('/forms/', '/forms/u/0/');
    const checkbox = await inspect(browser, fixture({ responseCopy: '<label><input type="checkbox">Send me a copy of my responses</label>' }), accountScopedUrl);
    assert.equal(checkbox.responseCopy, 'checkbox');

    await assert.rejects(inspect(browser, fixture({ upload: false, responseCopy: '' })), /Verify the invoice PDF upload control/);
  } finally {
    await browser.close();
  }
});
