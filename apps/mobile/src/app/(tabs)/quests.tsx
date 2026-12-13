import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, cacheQuests } from "../../api";
import { availabilityOf, byUrgency, filmBlock, soonest, type Availability } from "../../availability";
import { isOver, useNow } from "../../components/Availability";
import { CampaignCard } from "../../components/CampaignCard";
import { QuestSheet } from "../../components/QuestSheet";
import { CardSkeletons } from "../../components/Skeleton";
import { Ticket } from "../../components/Ticket";
import { ErrorView, OfflineNote, P } from "../../components/ui";
import { t } from "../../i18n";
import { ribbonFor } from "../../shades";
import { TIMING } from "../../motion";
import { usePerson } from "../../person";
import { colors } from "../../theme";
import type { Campaign, Quest } from "../../types";

const OPENED_AT = Date.now();

const MOVE = LinearTransition.duration(TIMING.enter);

export default function Quests() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<{ quest: Quest; a: Availability | null } | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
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
      // Which quests already have a clip of mine: the list works without it.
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
    if (!open || leaving.current || filmBlock(open.a, now, done.has(open.quest.id))) return;
    leaving.current = true;
    const questId = open.quest.id;
    setOpen(null);
    router.push({ pathname: "/camera", params: { questId } });
  };

  if (error && !campaigns) return <ErrorView message={t.common.network} onRetry={load} />;
  if (!campaigns) return <CardSkeletons />;

  // What closes first comes first, both for campaigns and for their quests.
  const rows = byUrgency(
    campaigns.map((c, place) => {
      const quests = byUrgency(
        c.quests.map((quest, i) => ({ quest, ribbon: ribbonFor(place * 3 + i), a: availabilityOf(quest, OPENED_AT) })),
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
        sent={!!open && done.has(open.quest.id)}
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
