import type { ReactElement } from 'react';
import { useLanguageStore } from '../../stores/languageStore';
import { Footer } from '../components/Footer';

export function FooterContainer(): ReactElement {
  const language = useLanguageStore((state) => state.language);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  return <Footer language={language} onLanguageChange={setLanguage} />;
}
