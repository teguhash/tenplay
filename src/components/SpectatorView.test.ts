import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createSession, updateCourtLiveScore } from '../engine/session';
import {
  adjustLiveGames,
  awardTennisPoint,
  setLivePointDirect,
  toggleLiveNoAd,
} from '../engine/scoring';
import { getSessionClubs } from '../engine/stats';
import { SpectatorCourtCard } from './SpectatorView';

function makeActiveSession() {
  return createSession(
    {
      name: 'Sunday Morning Doubles',
      mode: 'doubles',
      partnerMode: 'random',
      courtFlow: 'independent',
      courtNames: ['Court 1', 'Court 2'],
      playerNames: ['Alice', 'Bob', 'Cara', 'Dan'],
    },
    { now: 10_000, autoAssign: true, seed: 11 },
  );
}

function renderCourt(session: ReturnType<typeof makeActiveSession>, courtIdx = 0) {
  const court = session.courts[courtIdx];
  const playerById = new Map(session.players.map((p) => [p.id, p]));
  const nameOf = (id: string) => playerById.get(id)?.name ?? 'Unknown';
  return renderToStaticMarkup(
    createElement(SpectatorCourtCard, {
      court,
      session,
      clubs: getSessionClubs(session),
      now: 75_000,
      nameOf,
    }),
  );
}

describe('SpectatorCourtCard current game score display', () => {
  it('shows 0-0 games and 0-0 points for newly started active matches instead of hiding behind VS', () => {
    const session = makeActiveSession();
    const match = session.courts[0].currentMatch!;
    expect(match.liveScore).toBeUndefined();

    const html = renderCourt(session, 0);
    const playerById = new Map(session.players.map((p) => [p.id, p]));
    const teamA = match.teamA.map((id) => playerById.get(id)!.name).join(' &amp; ');
    const teamB = match.teamB.map((id) => playerById.get(id)!.name).join(' &amp; ');

    expect(html).not.toContain('>VS<');
    expect(html).toContain('Games');
    expect(html).toContain('Points');
    expect(html).toContain(`aria-label="${teamA} games"`);
    expect(html).toContain(`aria-label="${teamA} points"`);
    expect(html).toContain(`aria-label="${teamB} games"`);
    expect(html).toContain(`aria-label="${teamB} points"`);
    // Both games and points render 0 explicitly
    expect(html).toMatch(new RegExp(`aria-label="${teamA} games"[^>]*>0<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamA} points"[^>]*>0<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamB} games"[^>]*>0<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamB} points"[^>]*>0<`));
  });

  it('shows both games and current-game points even when points reset to 0-0 after a game', () => {
    let session = makeActiveSession();
    const c1 = session.courts[0].id;
    session = updateCourtLiveScore(session, c1, (sc) => adjustLiveGames(sc, 'teamA', 2));
    session = updateCourtLiveScore(session, c1, (sc) => adjustLiveGames(sc, 'teamB', 1));

    const html = renderCourt(session, 0);
    const match = session.courts[0].currentMatch!;
    const playerById = new Map(session.players.map((p) => [p.id, p]));
    const teamA = match.teamA.map((id) => playerById.get(id)!.name).join(' &amp; ');
    const teamB = match.teamB.map((id) => playerById.get(id)!.name).join(' &amp; ');

    expect(html).toMatch(new RegExp(`aria-label="${teamA} games"[^>]*>2<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamA} points"[^>]*>0<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamB} games"[^>]*>1<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamB} points"[^>]*>0<`));
  });

  it('shows live mid-game points, Deuce, No-Ad deciding point, and team-named Advantage', () => {
    let session = makeActiveSession();
    const c1 = session.courts[0].id;
    const match = session.courts[0].currentMatch!;
    const playerById = new Map(session.players.map((p) => [p.id, p]));
    const teamA = match.teamA.map((id) => playerById.get(id)!.name).join(' &amp; ');
    const teamB = match.teamB.map((id) => playerById.get(id)!.name).join(' &amp; ');

    // 30 - 15
    session = updateCourtLiveScore(session, c1, (sc) => awardTennisPoint(sc, 'teamA'));
    session = updateCourtLiveScore(session, c1, (sc) => awardTennisPoint(sc, 'teamA'));
    session = updateCourtLiveScore(session, c1, (sc) => awardTennisPoint(sc, 'teamB'));
    let html = renderCourt(session, 0);
    expect(html).toMatch(new RegExp(`aria-label="${teamA} points"[^>]*>30<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamB} points"[^>]*>15<`));

    // Deuce (40 - 40)
    session = updateCourtLiveScore(session, c1, (sc) => setLivePointDirect(sc, 'teamA', '40'));
    session = updateCourtLiveScore(session, c1, (sc) => setLivePointDirect(sc, 'teamB', '40'));
    html = renderCourt(session, 0);
    expect(html).toContain('Deuce');
    expect(html).toMatch(new RegExp(`aria-label="${teamA} points"[^>]*>40<`));
    expect(html).toMatch(new RegExp(`aria-label="${teamB} points"[^>]*>40<`));

    // No-Ad Deciding Point
    session = updateCourtLiveScore(session, c1, toggleLiveNoAd);
    html = renderCourt(session, 0);
    expect(html).toContain('No-Ad');
    expect(html).toContain('Deciding Point');

    // Advantage with team name
    session = updateCourtLiveScore(session, c1, (sc) => setLivePointDirect(sc, 'teamA', 'AD'));
    html = renderCourt(session, 0);
    expect(html).toMatch(new RegExp(`aria-label="${teamA} points"[^>]*>AD<`));
    expect(html).toContain(`Adv ${teamA}`);
    expect(html).not.toContain('Adv Team A');
  });

  it('renders open state when no match is active on the court', () => {
    const session = makeActiveSession();
    const html = renderCourt(session, 1);
    expect(html).toContain('Open');
    expect(html).toContain('No match currently on this court');
  });
});
