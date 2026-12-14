import { createPlayer } from "../characters/player.js";

export type HumanPlayer = ReturnType<typeof createPlayer>;

const hex = (value: number) => "#" + value.toString(16).padStart(6, "0");

export function createKickerPlayer(
  jerseyHex: number,
  name = "PLAYER",
  _number = 10,
): HumanPlayer {
  return createPlayer({
    jersey: hex(jerseyHex),
    shorts: "#ffffff",
    socks: hex(jerseyHex),
    trim: "#ffffff",
    boots: "#151515",
    skin: "#f5e1c7",
    hair: "#2a1a0a",
    hairStyle: "quiff",
    beard: false,
    build: 1.0,
    height: 1.1,
    number: 95,
    name: name.toUpperCase().slice(0, 12),
  });
}

export function createFemalePlayer(
  overrides: Record<string, unknown> = {},
): HumanPlayer {
  return createPlayer({
    jersey: "#187c77",
    shorts: "#1a1a1a",
    socks: "#187c77",
    trim: "#ffffff",
    boots: "#1a1a1a",
    skin: "#f5e1c7",
    hair: "#3a2112",
    hairStyle: "long",
    beard: false,
    build: 0.8,
    height: 1.35,
    number: 7,
    name: "FAN",
    ...overrides,
  });
}

export function createKeeperPlayer(): HumanPlayer {
  return createPlayer({
    jersey: "#f5c400",
    shorts: "#1a1a1a",
    socks: "#f5c400",
    trim: "#1a1a1a",
    boots: "#101010",
    skin: "#d6a06a",
    hair: "#2b1810",
    hairStyle: "short",
    beard: true,
    build: 1.1,
    height: 1.5,
    number: 1,
    name: "KEEPER",
  });
}
