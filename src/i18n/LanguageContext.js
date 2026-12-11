import { createContext, useContext } from 'react';

/** App.js provides changeLanguage(code); it saves the choice and redraws every screen. */
export const LanguageContext = createContext({ changeLanguage: async () => {} });
export const useChangeLanguage = () => useContext(LanguageContext).changeLanguage;
