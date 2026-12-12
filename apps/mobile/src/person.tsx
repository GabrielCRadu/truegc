import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { LANG } from "./i18n";
import type { Terms, User } from "./types";

const KEY = "truegc.account"; // the one account on this phone
const CONSENT_KEY = "truegc.consent"; // { [userId]: { version, at } }

type Consents = Record<string, { version: string; at: string }>;

type PersonState = {
  person: User | null;
  ready: boolean;
  choose: (u: User | null) => Promise<void>;
  /** Image-use terms from the database; null until loaded. */
  terms: Terms | null;
  termsFailed: boolean;
  loadTerms: () => void;
  /** True when this person agreed to the current terms on this phone. */
  hasConsent: (userId: string) => boolean;
  giveConsent: (userId: string) => Promise<void>;
};

const Ctx = createContext<PersonState>({
  person: null,
  ready: false,
  choose: async () => {},
  terms: null,
  termsFailed: false,
  loadTerms: () => {},
  hasConsent: () => false,
  giveConsent: async () => {},
});

export function PersonProvider({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<User | null>(null);
  const [consents, setConsents] = useState<Consents>({});
  const [ready, setReady] = useState(false);
  const [terms, setTerms] = useState<Terms | null>(null);
  const [termsFailed, setTermsFailed] = useState(false);

  const loadTerms = useCallback(() => {
    setTermsFailed(false);
    api.terms(LANG).then(setTerms, () => setTermsFailed(true));
  }, []);

  useEffect(() => {
    loadTerms();
    Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(CONSENT_KEY)])
      .then(([p, c]) => {
        setPerson(p ? (JSON.parse(p) as User) : null);
        setConsents(c ? (JSON.parse(c) as Consents) : {});
      })
      .catch(() => setPerson(null))
      .finally(() => setReady(true));
  }, [loadTerms]);

  const choose = async (u: User | null) => {
    setPerson(u);
    if (u) await AsyncStorage.setItem(KEY, JSON.stringify(u));
    else await AsyncStorage.removeItem(KEY);
  };

  // Offline (terms unknown) an earlier consent still counts.
  const hasConsent = (userId: string) => !!consents[userId] && (!terms || consents[userId].version === terms.version);

  const giveConsent = async (userId: string) => {
    if (!terms) return;
    const next = { ...consents, [userId]: { version: terms.version, at: new Date().toISOString() } };
    setConsents(next);
    await AsyncStorage.setItem(CONSENT_KEY, JSON.stringify(next));
  };

  return (
    <Ctx.Provider value={{ person, ready, choose, terms, termsFailed, loadTerms, hasConsent, giveConsent }}>
      {children}
    </Ctx.Provider>
  );
}

export const usePerson = () => useContext(Ctx);
