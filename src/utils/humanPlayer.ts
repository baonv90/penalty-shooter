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
    skin: "#e0ac69",
    hair: "#2a1a0a",
    hairStyle: "quiff",
    beard: false,
    build: 1.0,
    height: 1.15,
    number: 95,
    name: name.toUpperCase().slice(0, 12),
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
    height: 1.2,
    number: 1,
    name: "KEEPER",
  });
}
