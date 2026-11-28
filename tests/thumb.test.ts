import { describe, expect, it } from 'vitest';
import { thumbTiles, worldPx } from '../src/ui/thumb';

describe('thumbTiles', () => {
  it('centres the window on the place', () => {
    const z = 12;
    const tiles = thumbTiles(21.124, -11.4017, z, 256, 256);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThanOrEqual(4);
    // The place sits at 50% / 50% of the window: check through the first tile's origin.
    const c = worldPx(21.124, -11.4017, z);
    const t = tiles[0];
    const tx = Number(t.url.match(/\/tile\/\d+\/\d+\/(\d+)/)![1]);
    const ty = Number(t.url.match(/\/tile\/\d+\/(\d+)\//)![1]);
    expect(((c.x - tx * 256) / 256) * 100 + t.left).toBeCloseTo(50, 5);
    expect(((c.y - ty * 256) / 256) * 100 + t.top).toBeCloseTo(50, 5);
  });
});
