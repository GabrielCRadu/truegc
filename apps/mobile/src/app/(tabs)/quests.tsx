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
  // Which campaigns are unfolded. The tab stays mounted, so this survives switching.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  const { person } = usePerson();
  const leaving = useRef(false); // a double tap must not open two cameras
  const now = useNow();

  const toggle = (id: string) =>
    setUnfolded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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
      // Only for the check marks: the list works without it.
      api.profile(person.id).then(
        (p) => setDone(new Set(p.videos.filter((v) => v.state !== "REJECTED").map((v) => v.submission.questId))),
        () => {},
      );
    }, [load, person]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const film = () => {
    if (!open || leaving.current || isBlocked(open.a, now)) return;
    leaving.current = true;
    const questId = open.quest.id;
    setOpen(null);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !campaigns) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!campaigns) return <CardSkeletons />;

  // What closes first comes first, both for campaigns and for their quests.
  const rows = byUrgency(
    campaigns.map((c) => {
      const quests = byUrgency(
        c.quests.map((quest, i) => ({ quest, a: availabilityOf(quest, i, STARTED, now) })),
        ({ a }) => ({ closesAt: a?.closesAt ?? null, blocked: isOver(a, now) }),
      );
      const live = quests.filter((q) => !isOver(q.a, now));
      const closesAt = soonest(live.map((q) => q.a?.closesAt ?? null));
      const next = live.find((q) => closesAt !== null && q.a?.closesAt === closesAt)?.a ?? null;
      return { campaign: c, quests, closesAt, next, blocked: live.length === 0 };
    }),
    (row) => row,
  );

  return (
    <SafeAreaView edges={["top"]} style={s.root}>
      <Animated.ScrollView
        contentContainerStyle={s.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
      >
        <OfflineNote visible={error} />
        {rows.length === 0 && <P muted>{t.quests.empty}</P>}
        {rows.map(({ campaign, quests, next, blocked }) => {
          const unfoldedNow = unfolded.has(campaign.id);
          return (
            <Animated.View key={campaign.id} layout={MOVE} style={s.group}>
              <CampaignCard
                title={campaign.name}
                count={quests.length}
                sent={quests.filter((q) => done.has(q.quest.id)).length}
                open={unfoldedNow}
                over={blocked}
                next={next}
                now={now}
                onPress={() => toggle(campaign.id)}
              />
              {unfoldedNow &&
                quests.map(({ quest, a }, i) => (
                  <Animated.View
                    key={quest.id}
                    entering={FadeInDown.duration(TIMING.enter).delay(i * TIMING.stagger)}
                    exiting={FadeOut.duration(TIMING.exit)}
                  >
                    <Ticket quest={quest} done={done.has(quest.id)} a={a} now={now} onPress={() => setOpen({ quest, a })} />
                  </Animated.View>
                ))}
              <View />
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
      <QuestSheet quest={open?.quest ?? null} a={open?.a ?? null} now={now} onClose={() => setOpen(null)} onFilm={film} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 16, paddingTop: 28, paddingBottom: 32, gap: 16 },
  group: { gap: 12 },
});
