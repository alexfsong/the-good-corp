import { sportByKey } from "./sports";

/** Nicknames that are more than one word, so "Alabama Crimson Tide" splits correctly. */
const LONG_NICKNAMES = [
  // Pro
  "Trail Blazers", "Maple Leafs", "Blue Jackets", "Golden Knights", "Red Wings",
  "Hockey Club", "Red Sox", "White Sox", "Blue Jays",
  // College
  "Crimson Tide", "Tar Heels", "Blue Devils", "Fighting Irish", "Yellow Jackets",
  "Golden Gophers", "Horned Frogs", "Red Raiders", "Demon Deacons", "Nittany Lions",
  "Scarlet Knights", "Sun Devils", "Golden Bears", "Mean Green", "Green Wave",
  "Golden Eagles", "Golden Hurricane", "Black Knights", "Rainbow Warriors",
  "Runnin' Rebels", "Big Red", "Big Green", "Blue Raiders",
  "Thundering Herd", "Ragin' Cajuns", "Ragin Cajuns", "Red Wolves", "Golden Flashes", "Red Foxes",
  "Golden Panthers", "Fightin' Blue Hens", "Blue Hens", "Fighting Illini",
  "Red Storm", "Blue Demons", "Golden Griffins", "Purple Eagles", "Great Danes",
  "River Hawks", "Black Bears", "Purple Aces", "Screaming Eagles", "Golden Grizzlies",
  "Golden Lions", "Delta Devils", "Fighting Camels", "Fighting Hawks", "Blue Hose",
  "Red Flash", "Mountain Hawks", "Golden Bison",
];

/** Splits a full team name into where they're from and what they're called. */
export function splitTeam(fullName: string): { place: string; nickname: string } {
  const long = LONG_NICKNAMES.find((n) => fullName.endsWith(` ${n}`));
  if (long) {
    return { place: fullName.slice(0, -long.length - 1), nickname: long };
  }
  const lastSpace = fullName.lastIndexOf(" ");
  if (lastSpace === -1) return { place: "", nickname: fullName };
  return { place: fullName.slice(0, lastSpace), nickname: fullName.slice(lastSpace + 1) };
}

/** The short name fans use: the nickname for pro teams, the school for college. */
export function shortTeam(fullName: string, sportKey: string): string {
  const { place, nickname } = splitTeam(fullName);
  return sportByKey(sportKey)?.college ? place || nickname : nickname;
}
