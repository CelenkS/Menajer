// Which game modules the UI loads. Static on purpose: probing for missing files would log 404s in the console.
// T1: when src/game/ui-port.js exists, set GAME_PORT to '../game/ui-port.js'.
// T3: when src/ui/screens/match.js exists, set MATCH_SCREEN to './match.js' (path relative to screens/index.js).
export const GAME_PORT = '../game/ui-port.js';
export const MATCH_SCREEN = './match.js';
