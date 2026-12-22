import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  readCurrentPosition,
  getGeolocationPermissionState,
  GeolocationError,
} from './geolocation';

describe('Shared Geolocation Utility', () => {
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      writable: true,
      configurable: true,
    });
  });

  it('reports unsupported when navigator.geolocation is absent', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      writable: true,
      configurable: true,
    });
    const state = await getGeolocationPermissionState();
    expect(state).toBe('unsupported');

    await expect(readCurrentPosition()).rejects.toThrow(GeolocationError);
  });

  it('reads coordinates accurately when geolocation succeeds', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        geolocation: {
          getCurrentPosition: vi.fn((success) =>
            success({
              coords: { latitude: 37.7749, longitude: -122.4194, accuracy: 15 },
            }),
          ),
        },
      },
      writable: true,
      configurable: true,
    });

    const coords = await readCurrentPosition();
    expect(coords).toEqual({
      latitude: 37.7749,
      longitude: -122.4194,
      accuracy: 15,
      capturedAt: expect.any(Number),
    });
  });

  it('computes median of 3 watchPosition samples to filter single-reading GPS jitter', async () => {
    const clearWatch = vi.fn();
    const watchPosition = vi.fn((success: PositionCallback) => {
      // Sample 1: outside (40m), Sample 2: jittery inside (28m), Sample 3: outside (42m)
      const readings = [
        { latitude: 12.97196, longitude: 80.2437, accuracy: 20 },
        { latitude: 12.97185, longitude: 80.2437, accuracy: 18 },
        { latitude: 12.97198, longitude: 80.2437, accuracy: 22 },
      ];
      for (const r of readings) {
        success({
          coords: r as GeolocationCoordinates,
          timestamp: Date.now(),
        } as GeolocationPosition);
      }
      return 42;
    });

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        geolocation: { watchPosition, clearWatch, getCurrentPosition: vi.fn() },
      },
      writable: true,
      configurable: true,
    });

    const coords = await readCurrentPosition();
    expect(clearWatch).toHaveBeenCalledWith(42);
    // Median of [12.97196, 12.97185, 12.97198] is 12.97196 (outside, jitter filtered out!)
    expect(coords.latitude).toBe(12.97196);
    expect(coords.accuracy).toBe(20);
  });
});
