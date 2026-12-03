import { describe, expect, it } from 'vitest';
import { PRODUCT_PLAN_MAX_LENGTH } from '../config.js';
import { harness } from './testing.js';

describe('stage control', () => {
  it('refuses to start play a second time once it has ended', () => {
    const h = harness();
    h.run({ type: 'END_PLAY' });
    expect(h.state.stage).toBe('CHANGE');
    const frozen = h.state.netWorthFrozen;
    expect(h.tryRun({ type: 'START_PLAY' })).toBe('WRONG_STAGE');
    h.run({ type: 'SET_STAGE', stage: 'DEMO' });
    expect(h.tryRun({ type: 'START_PLAY' })).toBe('WRONG_STAGE');
    expect(h.state.netWorthFrozen).toEqual(frozen);
    expect(h.state.turn).toBeNull();
  });

  it('starts play from the planning stages', () => {
    const h = harness({ start: false });
    h.run({ type: 'SET_STAGE', stage: 'BRIEFING' });
    h.run({ type: 'SET_STAGE', stage: 'PLANNING' });
    h.run({ type: 'START_PLAY' });
    expect(h.state.stage).toBe('PLAY');
  });

  it('only moves stages forward', () => {
    const h = harness({ start: false });
    h.run({ type: 'SET_STAGE', stage: 'PLANNING' });
    expect(h.tryRun({ type: 'SET_STAGE', stage: 'BRIEFING' })).toBe('WRONG_STAGE');
    expect(h.tryRun({ type: 'SET_STAGE', stage: 'PLANNING' })).toBe('WRONG_STAGE');
  });

  it('does not rewind a running game to an earlier stage', () => {
    const h = harness();
    expect(h.tryRun({ type: 'SET_STAGE', stage: 'BRIEFING' })).toBe('WRONG_STAGE');
    expect(h.state.stage).toBe('PLAY');
    expect(h.state.turn).not.toBeNull();
  });

  it('does not skip past PLAY before play has run', () => {
    const h = harness({ start: false });
    expect(h.tryRun({ type: 'SET_STAGE', stage: 'CHANGE' })).toBe('WRONG_STAGE');
    expect(h.tryRun({ type: 'SET_STAGE', stage: 'RESULTS' })).toBe('WRONG_STAGE');
    expect(h.state.stage).toBe('LOBBY');
  });

  it('may skip CHANGE once play has run', () => {
    const h = harness();
    h.run({ type: 'SET_STAGE', stage: 'DEMO' });
    expect(h.state.stage).toBe('DEMO');
    expect(h.state.netWorthFrozen).not.toBeNull();
  });
});

describe('product plan', () => {
  const planning = () => {
    const h = harness({ start: false });
    h.run({ type: 'SET_STAGE', stage: 'PLANNING' });
    return h;
  };

  it('is stored during PLANNING and can be replaced', () => {
    const h = planning();
    h.run({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: '  First idea  ' });
    expect(h.state.teams['A']!.productPlan).toBe('First idea');
    h.run({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: 'Better idea' });
    expect(h.state.teams['A']!.productPlan).toBe('Better idea');
    expect(h.state.teams['B']!.productPlan).toBeUndefined();
    expect(h.events.some((e) => e.type === 'PRODUCT_PLAN_SENT' && e.teamId === 'A')).toBe(true);
  });

  it('is refused outside PLANNING', () => {
    const lobby = harness({ start: false });
    expect(lobby.tryRun({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: 'x' })).toBe('WRONG_STAGE');
    const playing = harness();
    expect(playing.tryRun({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: 'x' })).toBe('WRONG_STAGE');
  });

  it('must not be blank or too long', () => {
    const h = planning();
    expect(h.tryRun({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: '   ' })).toBe('INVALID_INPUT');
    const long = 'x'.repeat(PRODUCT_PLAN_MAX_LENGTH + 1);
    expect(h.tryRun({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: long })).toBe('INVALID_INPUT');
    h.run({ type: 'SUBMIT_PRODUCT_PLAN', teamId: 'A', plan: 'x'.repeat(PRODUCT_PLAN_MAX_LENGTH) });
  });
});
