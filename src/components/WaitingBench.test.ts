import {
  Children,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createSession, togglePlayerStatus } from '../engine/session';
import { computePlayerStats, getSessionClubs } from '../engine/stats';
import type { Session } from '../types';
import { WaitingBench } from './WaitingBench';

function buildBenchProps(
  session: Session,
  onTogglePlayerStatus = vi.fn(),
) {
  const stats = computePlayerStats(session);
  const clubs = getSessionClubs(session);
  const waitingPlayers = session.players
    .filter((p) => p.status === 'active' && !stats[p.id]?.isOnCourt)
    .sort((a, b) => a.name.localeCompare(b.name));
  const waitingByClub = clubs
    ? ([
        waitingPlayers.filter((p) => p.clubId === clubs[0].id),
        waitingPlayers.filter((p) => p.clubId === clubs[1].id),
      ] as const)
    : null;
  const pausedPlayers = session.players
    .filter((p) => p.status === 'paused' && !stats[p.id]?.isOnCourt)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    session,
    stats,
    clubs,
    waitingPlayers,
    waitingByClub,
    pausedPlayers,
    onTogglePlayerStatus,
  };
}

function findButtons(
  node: ReactNode,
  out: ReactElement<{ 'aria-label'?: string; onClick?: () => void }>[] = [],
) {
  Children.forEach(node, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === 'button') {
      out.push(
        child as ReactElement<{ 'aria-label'?: string; onClick?: () => void }>,
      );
    }
    const props = child.props as { children?: ReactNode };
    if (props.children !== undefined) {
      findButtons(props.children, out);
    }
  });
  return out;
}

describe('WaitingBench pause and resume actions', () => {
  it('renders pause buttons for waiting players in standard mode and invokes onTogglePlayerStatus', () => {
    const session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob', 'Cara', 'Dan', 'Eve', 'Frank'],
      },
      { now: 10_000, autoAssign: true, seed: 42 },
    );

    const onToggle = vi.fn();
    const props = buildBenchProps(session, onToggle);
    expect(props.waitingPlayers).toHaveLength(2);
    expect(props.pausedPlayers).toHaveLength(0);

    const element = WaitingBench(props);
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Waiting Bench (2)');
    expect(html).not.toContain('Paused (');

    const buttons = findButtons(element);
    expect(buttons).toHaveLength(2);
    for (const player of props.waitingPlayers) {
      expect(html).toContain(`aria-label="Pause ${player.name}"`);
      const btn = buttons.find(
        (b) => b.props['aria-label'] === `Pause ${player.name}`,
      );
      expect(btn).toBeDefined();
      btn!.props.onClick?.();
      expect(onToggle).toHaveBeenCalledWith(player.id);
    }
  });

  it('moves a paused player into the Paused section with a Resume button wired to onTogglePlayerStatus', () => {
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob', 'Cara', 'Dan', 'Eve', 'Frank'],
      },
      { now: 10_000, autoAssign: true, seed: 42 },
    );

    const initialProps = buildBenchProps(session);
    const pausedTarget = initialProps.waitingPlayers[0];
    session = togglePlayerStatus(session, pausedTarget.id);

    const onToggle = vi.fn();
    const props = buildBenchProps(session, onToggle);
    expect(props.waitingPlayers).toHaveLength(1);
    expect(props.pausedPlayers.map((p) => p.id)).toEqual([pausedTarget.id]);

    const element = WaitingBench(props);
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Waiting Bench (1)');
    expect(html).toContain('1 paused');
    expect(html).toContain('Paused (1)');
    expect(html).toContain(`aria-label="Resume ${pausedTarget.name}"`);

    const buttons = findButtons(element);
    const resumeBtn = buttons.find(
      (b) => b.props['aria-label'] === `Resume ${pausedTarget.name}`,
    );
    expect(resumeBtn).toBeDefined();
    resumeBtn!.props.onClick?.();
    expect(onToggle).toHaveBeenCalledWith(pausedTarget.id);
  });

  it('renders pause buttons in club-sparring view and shows club indicator on paused players', () => {
    let session = createSession(
      {
        sessionType: 'sparring',
        clubs: [
          { id: 'club_a', name: 'North Club' },
          { id: 'club_b', name: 'South Club' },
        ],
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['A1', 'A2', 'A3', 'B1', 'B2', 'B3'],
        playerClubIds: [
          'club_a',
          'club_a',
          'club_a',
          'club_b',
          'club_b',
          'club_b',
        ],
      },
      { now: 10_000, autoAssign: true, seed: 7 },
    );

    const beforeProps = buildBenchProps(session);
    expect(beforeProps.waitingByClub?.[0]).toHaveLength(1);
    expect(beforeProps.waitingByClub?.[1]).toHaveLength(1);

    const onToggleBefore = vi.fn();
    const beforeElement = WaitingBench(
      buildBenchProps(session, onToggleBefore),
    );
    const beforeHtml = renderToStaticMarkup(beforeElement);

    const clubAWaiter = beforeProps.waitingByClub![0][0];
    const clubBWaiter = beforeProps.waitingByClub![1][0];
    expect(beforeHtml).toContain(`aria-label="Pause ${clubAWaiter.name}"`);
    expect(beforeHtml).toContain(`aria-label="Pause ${clubBWaiter.name}"`);

    const beforeButtons = findButtons(beforeElement);
    beforeButtons
      .find((b) => b.props['aria-label'] === `Pause ${clubAWaiter.name}`)!
      .props.onClick?.();
    expect(onToggleBefore).toHaveBeenCalledWith(clubAWaiter.id);

    // Pause the Club A waiter and verify resume control + club tooltip appear
    session = togglePlayerStatus(session, clubAWaiter.id);
    const onToggleAfter = vi.fn();
    const afterElement = WaitingBench(buildBenchProps(session, onToggleAfter));
    const afterHtml = renderToStaticMarkup(afterElement);

    expect(afterHtml).toContain('North Club');
    expect(afterHtml).toContain('title="North Club"');
    expect(afterHtml).toContain(`aria-label="Resume ${clubAWaiter.name}"`);
    expect(afterHtml).toContain(`aria-label="Pause ${clubBWaiter.name}"`);

    const afterButtons = findButtons(afterElement);
    afterButtons
      .find((b) => b.props['aria-label'] === `Resume ${clubAWaiter.name}`)!
      .props.onClick?.();
    expect(onToggleAfter).toHaveBeenCalledWith(clubAWaiter.id);
  });

  it('still shows the Paused section when all active players are currently on court', () => {
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob', 'Cara', 'Dan', 'Eve'],
      },
      { now: 10_000, autoAssign: true, seed: 5 },
    );

    const initial = buildBenchProps(session);
    expect(initial.waitingPlayers).toHaveLength(1);
    const soleWaiter = initial.waitingPlayers[0];
    session = togglePlayerStatus(session, soleWaiter.id);

    const html = renderToStaticMarkup(
      createElement(WaitingBench, buildBenchProps(session)),
    );

    expect(html).toContain('Waiting Bench (0)');
    expect(html).toContain('All active players are currently on court!');
    expect(html).toContain('Paused (1)');
    expect(html).toContain(`aria-label="Resume ${soleWaiter.name}"`);
  });

  it('shows paused empty-state copy when every player in the session is paused', () => {
    let session = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob'],
      },
      { now: 10_000, autoAssign: false, seed: 1 },
    );

    for (const p of session.players) {
      session = togglePlayerStatus(session, p.id);
    }

    const html = renderToStaticMarkup(
      createElement(WaitingBench, buildBenchProps(session)),
    );

    expect(html).toContain('All players are currently paused.');
    expect(html).toContain('Paused (2)');
    expect(html).toContain('aria-label="Resume Alice"');
    expect(html).toContain('aria-label="Resume Bob"');
  });
});
