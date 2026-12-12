import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { TERMS_VERSION } from "./terms";
import type { User } from "./types";

const KEY = "truegc.person";
const CONSENT_KEY = "truegc.consent"; // { [userId]: { version, at } }

type Consents = Record<string, { version: string; at: string }>;

type PersonState = {
  person: User | null;
  ready: boolean;
  choose: (u: User | null) => Promise<void>;
  /** True when this person agreed to the current terms on this phone. */
  hasConsent: (userId: string) => boolean;
  giveConsent: (userId: string) => Promise<void>;
};

const Ctx = createContext<PersonState>({
  person: null,
  ready: false,
  choose: async () => {},
  hasConsent: () => false,
  giveConsent: async () => {},
});

export function PersonProvider({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<User | null>(null);
  const [consents, setConsents] = useState<Consents>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(CONSENT_KEY)])
      .then(([p, c]) => {
        setPerson(p ? (JSON.parse(p) as User) : null);
        setConsents(c ? (JSON.parse(c) as Consents) : {});
      })
      .catch(() => setPerson(null))
      .finally(() => setReady(true));
  }, []);

  const choose = async (u: User | null) => {
    setPerson(u);
    if (u) await AsyncStorage.setItem(KEY, JSON.stringify(u));
    else await AsyncStorage.removeItem(KEY);
  };

  const hasConsent = (userId: string) => consents[userId]?.version === TERMS_VERSION;

  const giveConsent = async (userId: string) => {
    const next = { ...consents, [userId]: { version: TERMS_VERSION, at: new Date().toISOString() } };
    setConsents(next);
    await AsyncStorage.setItem(CONSENT_KEY, JSON.stringify(next));
  };

  return (
    <Ctx.Provider value={{ person, ready, choose, hasConsent, giveConsent }}>{children}</Ctx.Provider>
  );
}

export const usePerson = () => useContext(Ctx);
