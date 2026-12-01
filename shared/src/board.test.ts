import { describe, expect, it } from 'vitest';
import {
  BOARD,
  COMBOS,
  COMPONENTS,
  SIDES,
  componentAt,
  componentsOnSide,
  gridPosition,
  tileAt,
} from './board.js';
import {
  BOARD_SIZE,
  COMPONENT_COUNT,
  COMPONENTS_PER_SIDE,
  auctionOpeningBid,
  licencePrice,
  mortgageReceive,
  redeemCost,
} from './config.js';

describe('board layout', () => {
  it('has 40 tiles with matching indices', () => {
    expect(BOARD).toHaveLength(BOARD_SIZE);
    BOARD.forEach((tile, i) => expect(tile.index).toBe(i));
  });

  it('has 28 priced components, 7 per side', () => {
    expect(COMPONENTS).toHaveLength(COMPONENT_COUNT);
    for (const side of SIDES) {
      expect(componentsOnSide(side)).toHaveLength(COMPONENTS_PER_SIDE);
    }
  });

  it('places the four corners at 0, 10, 20 and 30', () => {
    expect(tileAt(0)).toMatchObject({ kind: 'corner', corner: 'start' });
    expect(tileAt(10)).toMatchObject({ kind: 'corner', corner: 'debug_jail' });
    expect(tileAt(20)).toMatchObject({ kind: 'corner', corner: 'hackathon' });
    expect(tileAt(30)).toMatchObject({ kind: 'corner', corner: 'tax_audit' });
  });

  it('gives every component a pass test and a non-zero price and rent', () => {
    for (const c of COMPONENTS) {
      expect(c.passTest.length).toBeGreaterThan(0);
      expect(c.price).toBeGreaterThan(0);
      expect(c.rent).toBeGreaterThan(0);
    }
  });

  it('maps indices onto the 11x11 grid ring without collisions', () => {
    const seen = new Set<string>();
    for (let i = 0; i < BOARD_SIZE; i++) {
      const { row, col } = gridPosition(i);
      expect(row).toBeGreaterThanOrEqual(1);
      expect(row).toBeLessThanOrEqual(11);
      expect(col).toBeGreaterThanOrEqual(1);
      expect(col).toBeLessThanOrEqual(11);
      const key = `${row}:${col}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(gridPosition(0)).toEqual({ row: 1, col: 1 });
    expect(gridPosition(10)).toEqual({ row: 1, col: 11 });
    expect(gridPosition(20)).toEqual({ row: 11, col: 11 });
    expect(gridPosition(30)).toEqual({ row: 11, col: 1 });
    expect(gridPosition(39)).toEqual({ row: 2, col: 1 });
  });

  it('only builds combos from real components', () => {
    for (const combo of COMBOS) {
      for (const index of combo.components) {
        expect(componentAt(index)).not.toBeNull();
      }
    }
  });
});

describe('money table', () => {
  const rows = [
    { price: 150, licence: 225, opening: 75, mortgage: 75, redeem: 125 },
    { price: 200, licence: 300, opening: 100, mortgage: 100, redeem: 150 },
    { price: 250, licence: 375, opening: 125, mortgage: 125, redeem: 175 },
    { price: 300, licence: 450, opening: 150, mortgage: 150, redeem: 200 },
    { price: 350, licence: 525, opening: 175, mortgage: 175, redeem: 225 },
  ];

  it.each(rows)('price $price', (row) => {
    expect(licencePrice(row.price)).toBe(row.licence);
    expect(auctionOpeningBid(row.price)).toBe(row.opening);
    expect(mortgageReceive(row.price)).toBe(row.mortgage);
    expect(redeemCost(row.price)).toBe(row.redeem);
  });

  it('covers every price that appears on the board', () => {
    const prices = new Set(COMPONENTS.map((c) => c.price));
    expect([...prices].sort((a, b) => a - b)).toEqual(rows.map((r) => r.price));
  });

  it('lets four weight-1 licences be bought for 900', () => {
    const weightOne = COMPONENTS.filter((c) => c.weight === 1);
    expect(weightOne).toHaveLength(4);
    const total = weightOne.reduce((sum, c) => sum + licencePrice(c.price), 0);
    expect(total).toBe(900);
  });
});
