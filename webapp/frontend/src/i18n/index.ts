// Configure localization with English as the default and French as an option.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from './locales/en.json'
import fr from './locales/fr.json'

export const LANGUAGES = ['en', 'fr'] as const
export type Language = (typeof LANGUAGES)[number]

const LANGUAGE_KEY = 'ase_lang'

// Use the user's saved language preference, falling back to English.
function getSavedLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY)
    return LANGUAGES.includes(saved as Language) ? (saved as Language) : 'en'
  } catch {
    return 'en'
  }
}

export const resources = {
  en: { translation: en },
  fr: { translation: fr },
} as const

// Save the language and set <html lang> for accessibility.
i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng
  try {
    localStorage.setItem(LANGUAGE_KEY, lng)
  } catch {
    // If storage is unavailable, keep the language for the current session.
  }
})

i18n.use(initReactI18next).init({
  resources,
  lng: getSavedLanguage(),
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  interpolation: { escapeValue: false },
})

export default i18n

// Form error message key, translated when displayed.
export type ErrorKey = `errors.${keyof typeof en.errors}`
