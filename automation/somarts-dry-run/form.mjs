const fields = [
  ['Email', 'dry-run@example.invalid', 'email'],
  ['Your name', 'Dummy Project Lead'],
  ['Name of Fiscally Sponsored Project', 'Dummy Project'],
  ['To whom should this payment be directed?', 'Dummy Illustrator'],
  ["Payee's Mailing Address", '123 Example Street, Example City, CA 00000'],
  ['Email address of the person or entity getting paid', 'dummy-payee@example.invalid', 'email'],
  ['Invoice #', 'DRY-RUN-001'],
  ['Invoice date', '2026-12-01', 'date'],
  ['Expense Amount', '1.00'],
  ['Expense Account', 'Artist fees (dummy)'],
  ['Expense description', 'Synthetic invoice - no payment'],
  ['Choose what kind of payment this is', 'Pay an Invoice'],
];

const optionalBlank = ['Routing Number', 'Account Number', 'Name on Account', 'Upload W-9', 'Upload contract'];
const invoiceFileName = 'DRY-RUN-001-dummy-invoice.pdf';

function dummyInvoicePdf() {
  const lines = [
    'DUMMY INVOICE - DO NOT PAY', 'Reference: DRY-RUN-001', 'Invoice date: 2026-12-01',
    'Payee: Dummy Illustrator', '123 Example Street, Example City, CA 00000',
    'Amount: USD 1.00 (synthetic test amount)',
  ];
  const stream = `BT /F1 14 Tf 60 730 Td 23 TL ${lines.map((line) =>
    `(${line.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  return Buffer.from(`${pdf}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

function formFixture() {
  const inputs = fields.map(([label, , type = 'text']) => `<label>${label}<input type="${type}"></label>`);
  const blank = optionalBlank.map((label) =>
    `<label>${label}<input type="${label.startsWith('Upload ') ? 'file' : 'text'}"></label>`);
  return `<!doctype html><html lang="en"><title>SOMArts dry-run fixture</title>
    <h1>Dummy funds request — no submission</h1>
    <form method="post" action="https://submission.invalid/disabled">
      ${inputs.join('\n')}${blank.join('\n')}
      <label>Upload invoice<input type="file" accept="application/pdf"></label>
      <label>Send me a copy of my responses<input type="checkbox"></label>
      <button type="button" disabled>Submit</button>
    </form></html>`;
}

export async function fillDummyForm(browser, { context = null, screenshot } = {}) {
  context ??= await browser.newContext({ offline: true });
  try {
    await context.setOffline(true);
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(formFixture());

    for (const [label, value] of fields) {
      const field = page.getByLabel(label, { exact: true });
      await field.fill(value);
      if (await field.inputValue() !== value) throw new Error(`Dummy field not filled: ${label}`);
    }

    const pdf = dummyInvoicePdf();
    const attachment = page.getByLabel('Upload invoice', { exact: true });
    await attachment.setInputFiles({ name: invoiceFileName, mimeType: 'application/pdf', buffer: pdf });
    const actualBytes = await attachment.evaluate(async (input) =>
      Array.from(new Uint8Array(await input.files[0].arrayBuffer())));
    if (!Buffer.from(actualBytes).equals(pdf)) throw new Error('Dummy invoice attachment differs');

    const copy = page.getByLabel('Send me a copy of my responses', { exact: true });
    await copy.check();
    if (!await copy.isChecked()) throw new Error('Dummy response-copy option was not selected');

    for (const label of optionalBlank) {
      if (await page.getByLabel(label, { exact: true }).inputValue()) {
        throw new Error(`Optional field unexpectedly populated: ${label}`);
      }
    }
    if (page.url() !== 'about:blank' || !await page.getByRole('button', { name: 'Submit' }).isDisabled()) {
      throw new Error('Expected offline fixture with a disabled Submit button');
    }
    if (screenshot) await page.screenshot({ path: screenshot, fullPage: true });

    return {
      result: 'dry_run_verified',
      fieldsVerified: fields.length,
      invoicePdfAttached: true,
      responseCopySelected: true,
      submitted: false,
    };
  } finally {
    await context.close();
  }
}
