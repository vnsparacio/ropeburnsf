import { chmod, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

export async function openChrome(profile, { offline = false } = {}) {
  await mkdir(profile, { recursive: true, mode: 0o700 });
  await chmod(profile, 0o700);
  return chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: false,
    ignoreDefaultArgs: ['--use-mock-keychain', '--password-store=basic'],
    offline,
    serviceWorkers: 'block',
    timeout: 20_000,
  });
}
