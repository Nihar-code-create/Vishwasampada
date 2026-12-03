import { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LANGUAGES, getLanguageInfo } from '../constants/languages';
import { getFontFamilies } from '../constants/theme';
import en from '../lib/translations/en';
import te from '../lib/translations/te';
import hi from '../lib/translations/hi';
import ta from '../lib/translations/ta';
import kn from '../lib/translations/kn';

const DICTIONARIES = { en, te, hi, ta, kn };
const LANGUAGE_KEY = 'vs_language';

const LanguageContext = createContext(null);

function resolveKey(dict, key) {
  return key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), dict);
}

function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState('en');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(LANGUAGE_KEY).then((stored) => {
      if (stored && DICTIONARIES[stored]) setLanguageState(stored);
      setLoaded(true);
    });
  }, []);

  const setLanguage = async (code) => {
    if (!DICTIONARIES[code]) return;
    setLanguageState(code);
    await AsyncStorage.setItem(LANGUAGE_KEY, code);
  };

  // Falls back to the English string (never a raw key) if a translation is
  // ever missing — safer than showing something like "settings.language"
  // on screen if a key gets added to en.js but missed elsewhere.
  const t = (key, vars) => {
    const dict = DICTIONARIES[language] || en;
    const value = resolveKey(dict, key) ?? resolveKey(en, key) ?? key;
    return interpolate(value, vars);
  };

  const fonts = getFontFamilies(getLanguageInfo(language).fontKey);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, fonts, languages: LANGUAGES, loaded }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
