import { beforeEach, describe, expect, it, vi } from 'vitest';

const STORAGE_KEY = 'eduportfolio.language';

/** The store as it is created on page load, reading localStorage again. */
async function freshStore(): Promise<typeof import('./languageStore').useLanguageStore> {
  vi.resetModules();
  const module = await import('./languageStore');
  return module.useLanguageStore;
}

describe('languageStore', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = '';
  });

  it('starts in Russian when nothing is saved', async () => {
    const store = await freshStore();

    expect(store.getState().language).toBe('ru');
    expect(document.documentElement.lang).toBe('ru');
  });

  it('starts in Russian when the saved value is unknown', async () => {
    localStorage.setItem(STORAGE_KEY, 'en');
    const store = await freshStore();

    expect(store.getState().language).toBe('ru');
  });

  it('starts in the saved language', async () => {
    localStorage.setItem(STORAGE_KEY, 'kk');
    const store = await freshStore();

    expect(store.getState().language).toBe('kk');
    expect(document.documentElement.lang).toBe('kk');
  });

  it('saves the language and sets <html lang>', async () => {
    const store = await freshStore();

    store.getState().setLanguage('kk');

    expect(store.getState().language).toBe('kk');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('kk');
    expect(document.documentElement.lang).toBe('kk');
  });
});
