import { RaceHud } from '../../ui/RaceHud';
import type { Actor } from '../../world/players';
import type { World } from '../../world/World';
import type { PlayerSessions } from './PlayerSessions';

/** What of the game the race's framing is made from. `Game` is one. */
export interface RaceScreensHost {
  readonly world: World;
  readonly sessions: PlayerSessions;
  /** Player one's: the page's own, where it always was. */
  readonly raceHud: RaceHud;
}

/**
 * **The Rail Race's framing, on the racing child's own part of the screen**:
 * the 3-2-1, the lap, the level choice and the card at the end. `RailRace`
 * raises moments and knows nothing of the DOM; this is the only place the
 * two meet.
 *
 * The HUD is also the touch controls on a phone: the ordinary on-screen
 * buttons are hidden while a ride has hold of her, so without its pad the
 * race would have no control at all there. Two signals: a tap (boost) and a
 * drag down and hold (duck); `RaceHud` tells them apart.
 *
 * With one player this is player one's HUD on the page, exactly as before.
 * With two, player one's is moved into her own pane for as long as she
 * races, and a child after the first has one of her own, made the first time
 * she races, in her pane, worded for her own device.
 */
export function showRaces(host: RaceScreensHost): void {
  const { railRace } = host.world;
  const others: (RaceHud | undefined)[] = [];
  const hudOf = (by: Actor | null): RaceHud => {
    const index = by?.index ?? 0;
    if (index === 0) return host.raceHud;
    const session = host.sessions.all[index];
    if (!session) return host.raceHud;
    const hud = (others[index] ??= new RaceHud(session.screen.overlay(), session.hint));
    hud.onChooseLevel = pick;
    return hud;
  };
  const hud = (): RaceHud => hudOf(railRace.racer);
  const pick: RaceHud['onChooseLevel'] = (level) => railRace.chooseLevel(level);

  railRace.takeTouchBoostPresses = () => hud().takeBoostPresses();
  railRace.touchDucking = () => hud().ducking;
  railRace.onHidden = (at) => hud().pointAtHer(at);
  host.raceHud.onChooseLevel = pick;
  railRace.onRaceMoment = (moment) => {
    const own = hud();
    switch (moment.kind) {
      case 'start':
        // Her own half's, while the screen is shared.
        if (host.sessions.shared && own === host.raceHud) own.mount(host.sessions.first.screen.overlay());
        // `setShown(true)` before `setRacers`: hiding is what disposes the
        // strip, so building it first would throw it away again.
        own.setShown(true);
        own.setRacers(moment.racers);
        break;
      case 'levelSelect':
        own.setLevelSelect(moment.shown);
        break;
      case 'levelPick':
        own.setChosen(moment.level);
        break;
      case 'controls':
        own.flashControlsTip();
        break;
      case 'standings':
        own.setStandings(moment.order);
        break;
      case 'count':
        own.setCount(moment.text);
        break;
      case 'lap':
        own.setLap(`Lap ${moment.lap} of ${moment.of}`);
        break;
      case 'bonk':
        own.flashBonk();
        break;
      case 'finish':
        own.setLap(null);
        break;
      case 'result':
        own.setBanner(moment.won ? 'won' : 'lost');
        break;
      case 'end':
        own.setShown(false);
        break;
    }
  };
}
