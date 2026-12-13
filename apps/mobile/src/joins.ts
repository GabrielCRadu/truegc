// The stored sign-ups of the account on this phone.
import AsyncStorage from "@react-native-async-storage/async-storage";

const key = (userId: string) => `truegc.joins.${userId}`;

export async function loadJoins(userId: string): Promise<Record<string, number>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key(userId))) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

export async function saveJoin(userId: string, questId: string): Promise<Record<string, number>> {
  const next = { ...(await loadJoins(userId)), [questId]: Date.now() };
  await AsyncStorage.setItem(key(userId), JSON.stringify(next));
  return next;
}
