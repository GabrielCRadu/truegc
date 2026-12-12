import { ScrollView } from "react-native";
import type { Quest } from "../types";
import { Poster } from "./Poster";
import { Body, Button, Popup } from "./ui";
import { describeQuest, t } from "../i18n";

/** Quest details popup: the quest's description, then Join. */
export function QuestDetails({ quest, onClose, onJoin }: { quest: Quest | null; onClose: () => void; onJoin: () => void }) {
  return (
    <Popup visible={!!quest} onClose={onClose}>
      {quest && (
        <>
          <Poster seed={quest.campaignId ?? quest.id} title={quest.title} kicker={t.quests.duration} height={170} titleSize={34} />
          {!!describeQuest(quest) && (
            <ScrollView style={{ maxHeight: 320 }}>
              <Body style={{ fontSize: 18, lineHeight: 26 }}>{describeQuest(quest)}</Body>
            </ScrollView>
          )}
          <Button label={t.common.join} onPress={onJoin} />
        </>
      )}
    </Popup>
  );
}
