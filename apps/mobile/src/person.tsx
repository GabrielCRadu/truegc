import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "./types";

const KEY = "truegc.person";

type PersonState = {
  person: User | null;
  ready: boolean;
  choose: (u: User | null) => Promise<void>;
};

const Ctx = createContext<PersonState>({ person: null, ready: false, choose: async () => {} });

export function PersonProvider({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => setPerson(raw ? (JSON.parse(raw) as User) : null))
      .catch(() => setPerson(null))
      .finally(() => setReady(true));
  }, []);

  const choose = async (u: User | null) => {
    setPerson(u);
    if (u) await AsyncStorage.setItem(KEY, JSON.stringify(u));
    else await AsyncStorage.removeItem(KEY);
  };

  return <Ctx.Provider value={{ person, ready, choose }}>{children}</Ctx.Provider>;
}

export const usePerson = () => useContext(Ctx);
