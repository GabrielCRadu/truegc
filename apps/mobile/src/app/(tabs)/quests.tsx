import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { availabilityOf, byUrgency, isBlocked, soonest, type Availability } from "../../availability";
import { isOver, useNow } from "../../components/Availability";
import { CampaignCard } from "../../components/CampaignCard";
import { QuestSheet } from "../../components/QuestSheet";
import { CardSkeletons } from "../../components/Skeleton";
import { Ticket } from "../../components/Ticket";
import { ErrorView, OfflineNote, P } from "../../components/ui";
import { t } from "../../i18n";
import { signedUp } from "../../join";
import { ribbonFor } from "../../shades";
import { loadJoins, saveJoin } from "../../joins";
import { TIMING } from "../../motion";
import { usePerson } from "../../person";
import { colors } from "../../theme";
import type { Campaign, Quest } from "../../types";

// The invented deadlines of the mockup count from here.
const STARTED = Date.now();

const MOVE = LinearTransition.duration(TIMING.enter);

export default function Quests() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<{ quest: Quest; a: Availability | null } | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [joins, setJoins] = useState<Record<string, number>>({});
  const [clips, setClips] = useState<{ questId: string; state: string; createdAt: string }[]>([]);
  // Which campaigns are unfolded; null until the person taps, then their choice
  // is kept. The tab stays mounted, so this survives switching.
  const [unfolded, setUnfolded] = useState<Set<string> | null>(null);
  const { person } = usePerson();
  const leaving = useRef(false); // a double tap must not open two cameras
  const now = useNow();

  const load = useCallback(async () => {
    try {
      const list = await api.campaigns();
      cacheQuests(list);
      setCampaigns(list.filter((c) => c.quests.length > 0));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      load();
      if (!person) return;
      loadJoins(person.id).then(setJoins);
      // Only for the check marks and freed places: the list works without it.
      api.profile(person.id).then(
        (p) => {
          setDone(new Set(p.videos.filter((v) => v.state !== "REJECTED").map((v) => v.submission.questId)));
          setClips(p.videos.map((v) => ({ questId: v.submission.questId, state: v.state, createdAt: v.submission.createdAt })));
        },
        () => {},
      );
    }, [load, person]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const joined = signedUp(joins, clips);

  // One tap from the sheet: it says a place is taken, then signs up and films.
  const film = async () => {
    if (!open || leaving.current) return;
    const questId = open.quest.id;
    const holds = joined.has(questId);
    if (!holds && isBlocked(open.a, now)) return;
    leaving.current = true;
    setOpen(null);
    if (!holds && person) setJoins(await saveJoin(person.id, questId));
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !campaigns) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!campaigns) return <CardSkeletons />;

  // What closes first comes first, both for campaigns and for their quests.
  const rows = byUrgency(
    campaigns.map((c, place) => {
      const quests = byUrgency(
        c.quests.map((quest, i) => {
          const ribbon = ribbonFor(place * 3 + i);
          const a = availabilityOf(quest, i, STARTED, now, undefined, place);
          // Invented numbers count this person's own place; real ones come counted.
          const mine = a?.mock && a.spots !== null && joined.has(quest.id);
          return { quest, ribbon, a: mine ? { ...a, taken: Math.min(a.spots!, a.taken + 1) } : a };
        }),
        ({ a }) => ({ closesAt: a?.closesAt ?? null, blocked: isOver(a, now) }),
      );
      const live = quests.filter((q) => !isOver(q.a, now));
      const closesAt = soonest(live.map((q) => q.a?.closesAt ?? null));
      return { campaign: c, quests, closesAt, blocked: live.length === 0 };
    }),
    (row) => row,
  );

  // The most urgent campaign starts open.
  const opened = unfolded ?? new Set(rows.slice(0, 1).map((r) => r.campaign.id));
  const toggle = (id: string) => {
    const next = new Set(opened);
    if (!next.delete(id)) next.add(id);
    setUnfolded(next);
  };

  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <Animated.ScrollView
        contentContainerStyle={s.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
      >
        <OfflineNote visible={error} />
        {rows.length === 0 && <P muted>{t.quests.empty}</P>}
        {rows.map(({ campaign, quests, blocked }) => {
          const unfoldedNow = opened.has(campaign.id);
          return (
            <Animated.View key={campaign.id} layout={MOVE} style={s.group}>
              <CampaignCard
                title={campaign.name}
                count={quests.length}
                sent={quests.filter((q) => done.has(q.quest.id)).length}
                open={unfoldedNow}
                over={blocked}
                onPress={() => toggle(campaign.id)}
              />
              {unfoldedNow &&
                quests.map(({ quest, ribbon, a }, i) => (
                  <Animated.View
                    key={quest.id}
                    entering={FadeInDown.duration(TIMING.enter).delay(i * TIMING.stagger)}
                    exiting={FadeOut.duration(TIMING.exit)}
                  >
                    <Ticket quest={quest} done={done.has(quest.id)} ribbon={ribbon} a={a} now={now} onPress={() => setOpen({ quest, a })} />
                  </Animated.View>
                ))}
              <View />
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
      <QuestSheet
        quest={open?.quest ?? null}
        a={open?.a ?? null}
        now={now}
        joined={!!open && joined.has(open.quest.id)}
        onClose={() => setOpen(null)}
        onFilm={film}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16, paddingTop: 28, paddingBottom: 32, gap: 16 },
  group: { gap: 12 },
});
