import { describe, expect, it } from 'vitest';
import { panRange, zoomRange } from './zoom';

describe('zoomRange', () => {
  it('zooms in around the anchor and keeps the anchor in place', () => {
    const r = zoomRange([0, 20], [0, 20], 5, 0.5, 2)!;
    expect(r[1] - r[0]).toBeCloseTo(10);
    // 5 was a quarter of the way along and still is.
    expect((5 - r[0]) / (r[1] - r[0])).toBeCloseTo(0.25);
  });

  it('returns null once the whole axis is visible again', () => {
    expect(zoomRange([4, 12], [0, 20], 8, 10, 2)).toBeNull();
  });

  it('never gets narrower than the minimum span and stays inside the axis', () => {
    const r = zoomRange([0, 4], [0, 20], 0, 0.01, 2)!;
    expect(r).toEqual([0, 2]);
  });
});

describe('panRange', () => {
  it('shifts the window and stops at the ends', () => {
    expect(panRange([4, 8], [0, 20], 3)).toEqual([7, 11]);
    expect(panRange([4, 8], [0, 20], -10)).toEqual([0, 4]);
    expect(panRange([4, 8], [0, 20], 100)).toEqual([16, 20]);
  });
});
