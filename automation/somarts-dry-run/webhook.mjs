import { timingSafeEqual } from 'node:crypto';

function compactId(id) {
  return typeof id === 'string' ? id.replaceAll('-', '').toLowerCase() : '';
}

function matchesSecret(actual, expected) {
  if (!actual || !expected) return false;
  const supplied = Buffer.from(actual);
  const configured = Buffer.from(expected);
  return supplied.length === configured.length && timingSafeEqual(supplied, configured);
}

export function approvalWebhook({ secret, testTicketId, runDryRun }) {
  const allowedTicketId = compactId(testTicketId);

  return async function handle(request) {
    const path = new URL(request.url).pathname;
    if (path === '/health' && request.method === 'GET') {
      return Response.json({ mode: 'dry-run', formSubmissionEnabled: false });
    }
    if (path !== '/notion/approved' || request.method !== 'POST') {
      return Response.json({ error: 'not_found' }, { status: 404 });
    }
    if (!secret || !/^[a-f0-9]{32}$/.test(allowedTicketId)) {
      return Response.json({ error: 'test_connection_not_configured' }, { status: 503 });
    }
    if (!matchesSecret(request.headers.get('x-rope-burn-webhook-token'), secret)) {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: 'invalid_event' }, { status: 400 });
    }
    const page = payload?.data;
    const status = page?.properties?.Status;
    if (page?.object !== 'page' || compactId(page.id) !== allowedTicketId ||
        status?.status?.name !== 'Approved') {
      return Response.json({ result: 'ignored', submitted: false });
    }

    try {
      const result = await runDryRun();
      console.info('Approved dummy invoice dry run completed. No form submitted.');
      return Response.json(result);
    } catch {
      console.error('Approved dummy invoice dry run failed. No form submitted.');
      return Response.json({ error: 'dry_run_failed', submitted: false }, { status: 502 });
    }
  };
}
