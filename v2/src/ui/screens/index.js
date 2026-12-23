// Registers every screen once. T3's match screens (screens/match*.js) are loaded if present.
import './start.js';
import './home.js';
import './squad.js';
import './player.js';
import './compare.js';
import './tactics.js';
import './training.js';
import './academy.js';
import './comps.js';
import './transfer.js';
import './club.js';
import './season.js';
import './nations.js';
import './career.js';
import './gameday.js';
import './settings.js';
import './credits.js';
import { MATCH_SCREEN } from '../port-config.js';
if (MATCH_SCREEN) { try { await import(MATCH_SCREEN); } catch (e) { console.warn('Canlı maç ekranı yüklenemedi', e); } }
