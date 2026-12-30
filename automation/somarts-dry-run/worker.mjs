import { launch } from '@cloudflare/playwright';
import { fillDummyForm } from './form.mjs';
import { approvalWebhook } from './webhook.mjs';

export default {
  fetch(request, env) {
    return approvalWebhook({
      secret: env.NOTION_WEBHOOK_TOKEN,
      testTicketId: env.TEST_TICKET_ID,
      async runDryRun() {
        const browser = await launch(env.BROWSER);
        try {
          return await fillDummyForm(browser);
        } finally {
          await browser.close();
        }
      },
    })(request);
  },
};
