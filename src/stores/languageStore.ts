import { create } from 'zustand';

export type Language = 'ru' | 'kk';

const STORAGE_KEY = 'eduportfolio.language';

/** Saved language; Russian when nothing is saved or storage is not available (private mode, blocked). */
function readSavedLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'kk' ? 'kk' : 'ru';
  } catch {
    return 'ru';
  }
}

function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage is not available: the choice works until the page is reloaded.
  }
}

function applyLanguage(language: Language): void {
  document.documentElement.lang = language;
}

interface LanguageState {
  language: Language;
  setLanguage: (language: Language) => void;
}

const initialLanguage = readSavedLanguage();
applyLanguage(initialLanguage);

export const useLanguageStore = create<LanguageState>((set) => ({
  language: initialLanguage,

  setLanguage: (language) => {
    saveLanguage(language);
    applyLanguage(language);
    set({ language });
  },
}));
