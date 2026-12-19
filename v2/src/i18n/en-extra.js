// Hand-written English additions: pieces the extractor cannot see (built from data at run time) and pattern rules.
export const EN_EXTRA = {
  'iç sahada': 'at home', 'deplasmanda': 'away', 'boş': 'empty', 'beklenti': 'expectation', 'ilk üç': 'top three', 'ilk beş': 'top five',
  'ilk on': 'top ten', 'şampiyonluk': 'title', 'küme düşmeme': 'avoid relegation', 'orta sıralar': 'mid-table', 'play-off': 'play-offs',
  'G / B / M': 'W / D / L', 'G/B/M': 'W/D/L', 'yabancı': 'foreign', 'sezonu': 'season',
  'Ligi': 'League', 'Kupası': 'Cup', 'hafta': 'week', 'oyuncu': 'player', 'oyuncular': 'players', 'gün': 'days', 'yıl': 'years',
};
/** [regex on the Turkish text, English replacement]; $n groups pass through tx() first. */
export const EN_RULES = [
  [/^(.+?) (\d)\. Ligi$/, '$1 League $2'],
  [/^(.+?) Ligi$/, '$1 League'],
  [/^(.+?) Süper Kupası$/, '$1 Super Cup'],
  [/^(.+?) Kupası$/, '$1 Cup'],
  [/^(\d+)\. hafta$/, 'Matchday $1'],
  [/^(.+?), (\d+)\. hafta$/, '$1, matchday $2'],
  [/^%(\d+)$/, '$1%'],
  [/^(\d{4}\/\d{2}) sezonu, (\d+) maç$/, '$1 season, $2 matches'],
  [/^(\d+) oyuncu, (\d+) yabancı$/, '$1 players, $2 foreign'],
  [/^(.+?) sezonu$/, '$1 season'],
  [/^(\d+) gün$/, '$1 days'],
  [/^(\d+) yıl$/, '$1 years'],
];
