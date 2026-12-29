/** Field photographs from the walk, keyed by the showroom they were taken at. */
export type FieldPhoto = { file: string; id: string };

/** Full-width frames for the scroller: daylight in Al Qadisiyah, then Al Shifa after dark. */
export const SCROLL_PHOTOS: FieldPhoto[] = [
  { file: "n-rayat", id: "D0304" },
  { file: "d0258-1", id: "D0258" },
  { file: "d0261-1", id: "D0261" },
  { file: "s-qahtani", id: "S0113" },
  { file: "s-odaini", id: "S0098" },
  { file: "s-uruba", id: "S0010" },
];

export const TUNNEL_PHOTOS = [
  "q-street-fullspeed", "s-ajyal", "n-rc-facade", "s-autopark", "n-rolls", "s-nufai", "q-street-binomaira", "s-imtiyaz",
  "d0258-1", "s-kathiri", "n-gclass-front", "s-otaibi", "n-saber-facade", "s-raad", "q-barimi-mclaren", "s-ramz",
  "d0141-1", "s-suwaidan", "n-nojoom-facade", "s-shumukh", "n-rc-mercedes", "s-ustul", "q-barimi-rolls", "s14sbr-2",
  "n-porsche-row", "s15aqd-1", "n-rc-night", "s-qannas", "q-safh-hall", "s16asm-1", "d0261-2", "s-najoom",
  "n-rc-hall", "s-wafi", "q-street-ibtikar", "s-uruba", "n-rayat", "s-qahtani", "d0261-1", "s-odaini",
];
