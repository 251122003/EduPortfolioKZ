import { type Browser, type Page, expect, test } from '@playwright/test';

// TR-11: FR-1, FR-2 and UC-2 in a real browser against the local backend and frontend.
// A new organization sends a registration request, the seed admin verifies exactly that request,
// and the same organization signs in, issues an award and finds it in "Issued awards".
// Every value here is synthetic; only seed accounts are used (backend/prisma/seed.ts).
const ADMIN_LOGIN = 'admin@eduportfolio.test';
const ADMIN_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';
const ORG_PASSWORD = 'E2E-Org-Password-2026';

// Seed student "08031560001" + check digit 6; name and phone exactly as in the seed,
// so the award is attached to the existing record and no new student is created.
const SEED_STUDENT = {
  iin: '080315600016',
  fullName: 'Сейтқали Аружан',
  phone: '+7 701 000 00 01',
} as const;

interface RunData {
  orgName: string;
  bin: string;
  email: string;
  eventTitle: string;
  documentNumber: string;
}

/** Unique per run: organizations and awards are never deleted, so fixed values give 409 next time. */
function runData(): RunData {
  const now = Date.now();
  const suffix = `${now}-${Math.floor(Math.random() * 1_000_000)}`;
  return {
    orgName: `E2E Organization ${suffix}`,
    // BIN rule (registerOrganizationSchema, DB CHECK organizations_bin_format): exactly 12 digits,
    // no check digit. The last 12 digits of the millisecond clock change on every run.
    bin: String(now).slice(-12).padStart(12, '0'),
    email: `e2e-org-${suffix}@eduportfolio.test`,
    eventTitle: `E2E Olympiad ${suffix}`,
    documentNumber: `E2E-ORG-${suffix}`,
  };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Opens a page in its own browser context, so the session cookies of the two roles never mix. */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

async function staffLogin(page: Page, login: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Организация / админ' }).click();
  const panel = page.getByRole('tabpanel');
  await panel.getByLabel('Email', { exact: true }).fill(login);
  await panel.getByLabel('Пароль', { exact: true }).fill(password);
  await panel.getByRole('button', { name: 'Войти' }).click();
}

test('a new organization is verified by the admin and then issues an award', async ({ page, browser }) => {
  const data = runData();
  expect(data.bin).toMatch(/^\d{12}$/);

  await test.step('the organization sends a registration request', async () => {
    await page.goto('/register/organization');
    await page.getByLabel('Название организации', { exact: true }).fill(data.orgName);
    await page.getByLabel('БИН', { exact: true }).fill(data.bin);
    await page.getByLabel('Тип организации', { exact: true }).selectOption('organizer');
    await page.getByLabel('Контактное лицо', { exact: true }).fill('E2E методист, отдел олимпиад');
    await page.getByLabel('Email сотрудника', { exact: true }).fill(data.email);
    await page.getByLabel('Пароль', { exact: true }).fill(ORG_PASSWORD);
    await page.getByRole('button', { name: 'Отправить заявку' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Заявка отправлена' })).toBeVisible();
  });

  const adminPage = await newPage(browser);
  const orgPage = await newPage(browser);
  try {
    await test.step('the admin verifies exactly this request', async () => {
      await staffLogin(adminPage, ADMIN_LOGIN, ADMIN_PASSWORD);
      await expect(adminPage).toHaveURL(/\/admin$/);

      const card = adminPage.getByRole('article', { name: data.orgName, exact: true });
      await expect(card).toHaveCount(1);
      await expect(card).toContainText('Ожидает проверки');
      await card.getByRole('button', { name: 'Подтвердить' }).click();

      await expect(
        adminPage.getByRole('status').filter({ hasText: `Организация «${data.orgName}» подтверждена` }),
      ).toBeVisible();
      await expect(card).toContainText('Подтверждена');
      await expect(card.getByRole('button', { name: 'Подтвердить' })).toHaveCount(0);
    });

    await test.step('the same organization signs in to its area', async () => {
      await staffLogin(orgPage, data.email, ORG_PASSWORD);
      await expect(orgPage).toHaveURL(/\/org$/);
      await expect(orgPage.getByText(data.orgName, { exact: true })).toBeVisible();
      await expect(orgPage.getByRole('region', { name: 'Выданные награды' })).toBeVisible();
    });

    await test.step('create an event', async () => {
      const form = orgPage.getByRole('form', { name: 'Создать событие' });
      await form.getByLabel('Название', { exact: true }).fill(data.eventTitle);
      await form.getByLabel('Дата проведения', { exact: true }).fill(todayIso());
      await form.getByLabel('Уровень', { exact: true }).selectOption('regional');
      await form.getByLabel('Предмет', { exact: true }).fill('mathematics');
      await form.getByRole('button', { name: 'Создать событие' }).click();
      const events = orgPage.getByRole('list', { name: 'Список событий' });
      await expect(events.getByRole('listitem').filter({ hasText: data.eventTitle })).toBeVisible();
    });

    await test.step('issue an award for the new event', async () => {
      const form = orgPage.getByRole('form', { name: 'Выдать награду' });
      // The option text is "<title> (DD.MM.YYYY)", so the option is found by the unique title.
      const option = form.getByRole('option', { name: data.eventTitle });
      await expect(option).toHaveCount(1);
      const eventId = await option.getAttribute('value');
      if (eventId === null) throw new Error('the event option has no value');
      await form.getByLabel('Событие', { exact: true }).selectOption(eventId);
      await form.getByLabel('ИИН участника', { exact: true }).fill(SEED_STUDENT.iin);
      await form.getByLabel('ФИО участника', { exact: true }).fill(SEED_STUDENT.fullName);
      await form.getByLabel('Телефон участника', { exact: true }).fill(SEED_STUDENT.phone);
      await form.getByLabel('Тип награды', { exact: true }).selectOption('diploma');
      await form.getByLabel('Место', { exact: true }).fill('1');
      await form.getByLabel('Номер документа', { exact: true }).fill(data.documentNumber);
      await form.getByRole('button', { name: 'Выдать награду' }).click();
      await expect(form.getByRole('status').filter({ hasText: 'Награда выдана' })).toBeVisible();
    });

    const card = orgPage
      .getByRole('region', { name: 'Выданные награды' })
      .getByRole('article')
      .filter({ hasText: data.documentNumber });

    const expectIssuedAward = async (): Promise<void> => {
      await expect(card).toHaveCount(1);
      await expect(card).toContainText(data.documentNumber);
      await expect(card).toContainText(data.eventTitle);
      // OrgAwardCard shows the participant name and the status badge.
      await expect(card).toContainText(SEED_STUDENT.fullName);
      await expect(card).toContainText('Действителен');
    };

    await test.step('the award is in the list of issued awards', expectIssuedAward);

    await test.step('the award is still there after a reload', async () => {
      await orgPage.reload();
      await expectIssuedAward();
    });
  } finally {
    await adminPage.context().close();
    await orgPage.context().close();
  }
});
