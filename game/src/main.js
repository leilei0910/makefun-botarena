// BotArena entry point: mounts the arena/replay/leaderboard/compare/developer screens.
import { mountBotArenaApp } from './app-screens-arena-replay-league.js';

mountBotArenaApp(document.getElementById('app'), document.getElementById('tabs'));
