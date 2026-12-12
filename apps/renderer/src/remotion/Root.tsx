import { Composition } from "remotion";
import { Timeline } from "@truegc/contracts";
import { HookContentCta } from "./HookContentCta";
import { COMPOSITION_ID, FPS, HEIGHT, totalFrames, WIDTH } from "./timing";

// Default props so the composition opens in Remotion Studio without input.
const defaultProps: Timeline = {
  questId: "demo",
  template: "hook-content-cta",
  clips: [],
  captions: [],
  brand: {
    primaryColor: "#111111",
    accentColor: "#ffcc00",
    font: "Inter",
    ctaText: "Join the quest",
  },
};

export function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={HookContentCta}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      defaultProps={defaultProps}
      calculateMetadata={({ props }) => {
        const timeline = Timeline.parse(props);
        return { props: timeline, durationInFrames: totalFrames(timeline) };
      }}
    />
  );
}
