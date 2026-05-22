import type { RawMediaItem } from "@imago/shared";

/**
 * Generates synthetic IMAGO media items shaped like the real corpus.
 *
 * We seed real-looking patterns so the search demo actually has interesting hits:
 *   - mixed German/English captions
 *   - varied photographers (the credit field)
 *   - PUBLICATIONx<COUNTRY>x...xONLY restriction blocks on ~30% of items
 *   - some "no internet" / "editorial use only" tails
 *   - dates from 1945..2024, plus the 01.01.1900 "unknown" sentinel
 *
 * Deterministic by default (seeded LCG) so re-runs are reproducible.
 */

const PHOTOGRAPHERS = [
  "IMAGO / United Archives International",
  "IMAGO / teutopress",
  "IMAGO / ZUMA Press",
  "IMAGO / Sven Simon",
  "IMAGO / Action Plus",
  "IMAGO / Sports Press Photo",
  "IMAGO / Future Image",
  "IMAGO / Eibner-Pressefoto",
  "IMAGO / Picture Alliance",
  "IMAGO / Camera 4",
  "IMAGO / Belga",
  "IMAGO / Pixsell",
];

const SUBJECTS = [
  "Michael Jackson Pop Music USA Studio Stage Concert",
  "J.Morris Manchester Utd inside right football",
  "Angela Merkel Bundeskanzlerin Berlin Politik Rede",
  "FC Bayern München Bundesliga Stadion Fans Tor",
  "Berlin Wall Mauerfall 1989 Brandenburger Tor Menge",
  "Olympische Spiele Olympia Athleten Goldmedaille Podest",
  "Wimbledon Tennis Centre Court Final Match Trophy",
  "Formel 1 Grand Prix Rennstrecke Pole Position",
  "Concert Stage Rock Band Guitar Microphone Audience",
  "Demonstration Protest Banner Police Crowd Street",
  "Eishockey NHL Stanley Cup Slap Shot Goalie",
  "Boxen Heavyweight Championship Ring Knockout Punch",
  "Filmfestival Cannes Red Carpet Premiere Schauspieler",
  "Christmas Market Weihnachtsmarkt Glühwein Lichter Innenstadt",
  "Hurricane Storm Damage Coast Houses Flooded Aerial",
];

const RESTRICTION_PATTERNS = [
  "PUBLICATIONxINxGERxSUIxAUTxONLY",
  "PUBLICATIONxINxGERxONLY",
  "PUBLICATIONxINxUSAxONLY",
  "PUBLICATIONxINxGERxSUIxAUTxBELxNEDxONLY",
  "PUBLICATIONxEXCEPTxFRAxONLY",
  "PUBLICATIONxINxGBRxONLY",
  "", // no restriction
  "", // no restriction
  "", // no restriction (weight toward unrestricted)
];

const TAIL_NOTES = [
  "",
  "no internet use",
  "editorial use only",
  "",
  "",
];

/** Tiny LCG so the corpus is reproducible across runs. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function pick<T>(rand: () => number, arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)]!;
}

function pad(n: number, w: number): string {
  return n.toString().padStart(w, "0");
}

function randomDatum(rand: () => number): string {
  // 5% sentinel "unknown" date
  if (rand() < 0.05) return "01.01.1900";
  const year = 1945 + Math.floor(rand() * 80); // 1945..2024
  const month = 1 + Math.floor(rand() * 12);
  const day = 1 + Math.floor(rand() * 28); // safe day range
  return `${pad(day, 2)}.${pad(month, 2)}.${year}`;
}

function randomDimensions(rand: () => number): { hoehe: string; breite: string } {
  const aspects = [
    { h: 2460, w: 3643 },
    { h: 948, w: 1440 },
    { h: 1080, w: 1920 },
    { h: 2000, w: 3000 },
    { h: 3024, w: 4032 },
  ];
  const a = pick(rand, aspects);
  return { hoehe: String(a.h), breite: String(a.w) };
}

export function generateSeedData(count: number, seed = 42): RawMediaItem[] {
  const rand = lcg(seed);
  const items: RawMediaItem[] = [];

  // Always include the two examples from the brief as the first items.
  items.push({
    suchtext: "J.Morris, Manchester Utd inside right 7th January 1948 UnitedArchives00421716 PUBLICATIONxINxGERxSUIxAUTxONLY",
    bildnummer: "0059987730",
    fotografen: "IMAGO / United Archives International",
    datum: "01.01.1900",
    hoehe: "2460",
    breite: "3643",
  });
  items.push({
    suchtext: "Michael Jackson 11 95 her Mann Musik Gesang Pop USA Hemd leger Studio hoch ganz stehend Bühne",
    bildnummer: "0056821849",
    fotografen: "IMAGO / teutopress",
    datum: "01.11.1995",
    hoehe: "948",
    breite: "1440",
  });

  for (let i = items.length; i < count; i++) {
    const subject = pick(rand, SUBJECTS);
    const tail = pick(rand, TAIL_NOTES);
    const restriction = pick(rand, RESTRICTION_PATTERNS);
    const photographer = pick(rand, PHOTOGRAPHERS);
    const dims = randomDimensions(rand);
    const bildnummer = pad(50_000_000 + Math.floor(rand() * 50_000_000), 10);
    // Append a few "noise" words ~ how IMAGO captions actually look.
    const noise = pick(rand, ["Bühne hoch leger", "Press Photo black white", "high definition", "professional sport", "candid shot", "studio portrait"]);
    const suchtext = [subject, noise, tail, restriction].filter(Boolean).join(" ").trim();

    items.push({
      suchtext,
      bildnummer,
      fotografen: photographer,
      datum: randomDatum(rand),
      hoehe: dims.hoehe,
      breite: dims.breite,
    });
  }
  return items;
}
