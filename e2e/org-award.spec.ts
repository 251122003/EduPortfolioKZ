import { expect, test } from '@playwright/test';

// UC-2 in a real browser against the local backend and frontend, on seed data only
// (backend/prisma/seed.ts). Every value here is synthetic.
const ORG_LOGIN = 'org@eduportfolio.test';
const ORG_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';

// Seed student "08031560001" + check digit 6; name and phone exactly as in the seed,
// so the award is attached to the existing record and no new student is created.
const SEED_STUDENT = {
  iin: '080315600016',
  fullName: 'Сейтқали Аружан',
  phone: '+7 701 000 00 01',
} as const;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

test('organization creates an event, issues an award and sees it on /org', async ({ page }) => {
  // Unique per run: awards are never deleted, so a fixed document number would give 409 next time.
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const eventTitle = `E2E Olympiad ${suffix}`;
  const documentNumber = `E2E-${suffix}`;

  await test.step('log in as the seed organization', async () => {
    await page.goto('/login');
    await page.locator('#login-tab-staff').click();
    await page.locator('#login-login').fill(ORG_LOGIN);
    await page.locator('#login-password').fill(ORG_PASSWORD);
    await page.locator('#login-panel button[type="submit"]').click();
    await expect(page).toHaveURL(/\/org$/);
  });

  await test.step('create an event', async () => {
    const form = page.locator('form[aria-labelledby="create-event-title"]');
    await form.locator('#event-title').fill(eventTitle);
    await form.locator('#event-date').fill(todayIso());
    await form.locator('#event-level').selectOption('regional');
    await form.locator('#event-subject').fill('mathematics');
    await form.locator('button[type="submit"]').click();
    await expect(page.locator('section[aria-labelledby="org-events-title"] li', { hasText: eventTitle })).toBeVisible();
  });

  await test.step('issue an award for the new event', async () => {
    const option = page.locator('#award-eventId option', { hasText: eventTitle });
    await expect(option).toHaveCount(1);
    const eventId = await option.getAttribute('value');
    expect(eventId).not.toBeNull();
    await page.locator('#award-eventId').selectOption(eventId ?? '');
    await page.locator('#award-iin').fill(SEED_STUDENT.iin);
    await page.locator('#award-fullName').fill(SEED_STUDENT.fullName);
    await page.locator('#award-phone').fill(SEED_STUDENT.phone);
    await page.locator('#award-type').selectOption('diploma');
    await page.locator('#award-place').fill('1');
    await page.locator('#award-documentNumber').fill(documentNumber);
    await page.locator('section[aria-labelledby="org-issue-title"] button[type="submit"]').click();
  });

  const issuedAwards = page.locator('section[aria-labelledby="org-awards-title"]');
  const card = issuedAwards.locator('article', { hasText: documentNumber });

  await test.step('the award is in the list of issued awards', async () => {
    await expect(card).toBeVisible();
    await expect(card).toContainText(eventTitle);
  });

  await test.step('the award is still there after a reload', async () => {
    await page.reload();
    await expect(card).toBeVisible();
    await expect(card).toContainText(eventTitle);
  });
});
