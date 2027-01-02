import { publishingTime } from '../src/timing.js';

export const SOURCE = '448f0934-5b6f-811a-babe-000bd679e3e9';
export const TEST_PAGE = '448f0934-5b6f-8179-8824-f8eb3e8ac45e';
export const GROUPS = Object.freeze([
  { key: 'rope-burn', name: 'Rope Burn', path: '2100224983639778' },
  { key: 'races-bar', name: 'Race’s Bar', path: 'kinkgatherings' },
  { key: 'sfldg', name: 'SFLDG', path: 'sfldg', heading: "SFLDG - San Francisco Leathermen's Discussion Group" },
  { key: 'ldg-mentoring', name: 'LDG Mentoring', path: '186692994794195' },
  { key: 'gearup-weekend', name: 'GearUp Weekend', path: 'gearupweekend' },
].map(group => Object.freeze(group)));

export const facebook = 'https://www.facebook.com';
export const groupUrl = group => `${facebook}/groups/${group.path}/`;
export const sameId = (a, b) => typeof a === 'string' && typeof b === 'string' &&
  a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase();
export const canonicalName = name => name.replaceAll('’', "'").trim().toLowerCase();

export const actionable = {
  authentication: 'Facebook login expired or the profile identity could not be verified. Sign in to the dedicated Chrome profile.',
  permission: 'Facebook did not expose an enabled composer for this group. Check membership and posting permissions.',
  composer: 'The original caption, photo, or unambiguous submission control could not be verified.',
  prior: 'A matching group post is already visible. Reconcile it before taking any action.',
  ambiguous: 'The Facebook action may have happened. Check scheduled, pending and published posts before taking any action.',
  timing: 'Publish at is missing or disagrees with the existing Pacific publication rule.',
  late: 'The delivery window expired. An organizer must confirm a new delivery time.',
  content: 'The submission needs one original Notion-hosted PNG or JPEG and a supported nonempty caption.',
  media: 'The original Notion graphic could not be downloaded or verified. Check the file and integration access.',
  changed: 'The Notion submission or authorization changed before the Facebook action. Review the record.',
};

export function validateConfig(config) {
  if (!config || typeof config !== 'object' || typeof config.publishEnabled !== 'boolean') {
    throw new Error('Configuration must explicitly set publishEnabled.');
  }
  if (!config.publishEnabled) return config;
  const { authorization: grant } = config;
  const scope = Array.isArray(grant?.destinations) ? [...grant.destinations].sort() : [];
  if (!grant?.approvalReference?.trim() || !Number.isFinite(Date.parse(grant.cutover)) ||
      !Number.isFinite(Date.parse(grant.approvedAt)) ||
      Date.parse(grant.cutover) < Date.parse(grant.approvedAt) ||
      !Array.isArray(grant.creatorIds) || !grant.creatorIds.length ||
      !grant.creatorIds.every(id => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) ||
      scope.join(',') !== GROUPS.map(group => group.key).sort().join(',') ||
      typeof grant.featureRopeBurn !== 'boolean' || !profileKey(grant.facebookProfileUrl)) {
    throw new Error('Publishing requires an approval reference, approval and cutover times, verified creator IDs, all five destination keys, an explicit featuring choice and a Facebook profile URL.');
  }
  return config;
}

export function profileKey(value) {
  try {
    const url = new URL(value);
    if (url.origin !== facebook) return null;
    if (url.pathname === '/profile.php' && /^\d+$/.test(url.searchParams.get('id') ?? '')) {
      return `id:${url.searchParams.get('id')}`;
    }
    const slug = url.pathname.match(/^\/([a-zA-Z0-9.]+)\/?$/)?.[1]?.toLowerCase();
    return slug && !['me', 'login', 'login.php', 'checkpoint', 'home.php', 'recover', 'recover.php'].includes(slug) ? `slug:${slug}` : null;
  } catch {
    return null;
  }
}

export function groupPermalink(value, group) {
  try {
    const url = new URL(value, facebook);
    if (url.origin !== facebook) return null;
    const match = url.pathname.match(/^\/groups\/([a-zA-Z0-9.]+)\/(?:posts|permalink)\/(\d+)\/?$/);
    return match && [group.path, group.canonicalId].includes(match[1])
      ? `${facebook}/groups/${match[1]}/posts/${match[2]}/` : null;
  } catch {
    return null;
  }
}

export function isTest(row) {
  return row.test || sameId(row.id, TEST_PAGE) || /^\s*test only\b/i.test(row.title ?? '') ||
    /^\s*draft test only\b/i.test(row.caption ?? '');
}

export function eligible(row, grant) {
  return sameId(row.source, SOURCE) && row.test === false && !isTest(row) &&
    ['Submitted', 'Approved'].includes(row.review) &&
    grant.creatorIds.some(id => sameId(id, row.creator)) &&
    Date.parse(row.createdAt) >= Date.parse(grant.cutover);
}

export function timingFor(row) {
  const timing = publishingTime(row.createdAt);
  const approvedTime = Date.parse(row.publishAt);
  const matches = timing.dueAt
    ? approvedTime === Date.parse(timing.dueAt)
    : Math.floor(approvedTime / 60_000) === Math.floor(Date.parse(timing.publishAt) / 60_000);
  return matches ? timing : null;
}

export function deliveryWindow(row, timing, now) {
  const target = Date.parse(timing.publishAt);
  if (now < target) return 'future';
  const grace = timing.dueAt ? 15 * 60_000 : 24 * 60 * 60_000;
  return now <= target + grace ? 'due' : 'late';
}

export const existingDelivery = delivery =>
  Boolean(delivery?.link) || ['Scheduled', 'Pending approval', 'Published', 'Skipped'].includes(delivery?.status);
