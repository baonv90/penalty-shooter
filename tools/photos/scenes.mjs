/**
 * What to photograph. Each scene gets a `page` helper (see run.mjs):
 * step(seconds), press(), snap(label), shoot({ side, height, result }), store(file, code).
 */
const match = (options, goals = 0) => async (page) => {
  await page.store("gameStore", `
    const game = m.useGameStore.getState();
    game.setStadium(o.stadium); game.setGKType(0, o.keeper); game.setGKType(1, o.keeper);
    game.updateSettings("hard", "standard", "button"); game.startGame();
    if (o.goals) m.useGameStore.setState({ players: m.useGameStore.getState().players.map((player, i) =>
      ({ ...player, shots: i ? ["miss", "miss", "goal"] : Array(o.goals).fill("goal") })) });`, { ...options, goals });
};

export const SCENES = {
  menu: { menu: true, async play(page) { await page.wait(3000); await page.snap("home"); } },

  settings: {
    menu: true,
    async play(page) {
      await page.click("Settings");
      await page.wait(700);
      await page.snap("match");
      await page.tab(1);
      await page.snap("player");
    },
  },

  aim: {
    start: (options) => match(options),
    async play(page) {
      await page.step(0.9); await page.snap("1-side");
      await page.press(); await page.step(0.4); await page.snap("2-height");
      await page.press(); await page.step(0.35); await page.snap("3-timing");
    },
  },

  // The deciding goal: flight, banner, celebration, replay and winner.
  goal: {
    start: (options) => match(options, 3),
    async play(page, { device }) {
      await page.shoot({ side: 0.25, height: 0.7, result: "goal" });
      await page.step(0.1); await page.snap("1-in");
      await page.step(0.6); await page.snap("2-banner");
      await page.step(0.7); await page.snap("3-celebrate");
      if (device.tv) await page.step(5.5);
      else {
        await page.step(1.9); await page.snap("4-replay");
        await page.step(0.35); await page.snap("5-replay");
        await page.step(3.3);
      }
      await page.step(2.2); await page.snap("6-winner");
    },
  },

  save: {
    start: (options) => match(options),
    async play(page) {
      await page.shoot({ side: 0.42, height: 0.3, result: "save" });
      await page.step(0.1); await page.snap("1-save");
      await page.step(0.9); await page.snap("2-reaction");
      await page.step(0.9); await page.snap("3-reaction");
      await page.step(1.4); await page.snap("4-next");
      await page.step(1); await page.snap("5-next");
    },
  },

  solo: {
    start: () => (page) => page.store("careerStore", `
      m.useCareerStore.getState().startCareer("Photo"); m.useCareerStore.setState({ rank: 2, streak: 3, score: 900 });`),
    async play(page) {
      await page.step(0.4); await page.snap("1-start");
      await page.shoot({ side: 0.25, height: 0.5, result: "goal" });
      await page.step(0.9); await page.snap("2-bonus");
    },
  },

  training: {
    start: () => (page) => page.store("trainingStore", "m.useTrainingStore.getState().start();"),
    async play(page) {
      await page.step(0.4); await page.snap("1-start");
      await page.step(70, 5); await page.step(2.5); await page.snap("2-end");
    },
  },
};

export const DEVICES = {
  desktop: { width: 1280, height: 720 },
  tv: { width: 1280, height: 720, tv: true },
  phone: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
};
