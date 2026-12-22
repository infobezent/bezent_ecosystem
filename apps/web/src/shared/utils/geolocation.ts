export type GeolocationErrorCode =
  'UNSUPPORTED' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'UNKNOWN';

export class GeolocationError extends Error {
  readonly code: GeolocationErrorCode;

  constructor(code: GeolocationErrorCode, message: string) {
    super(message);
    this.name = 'GeolocationError';
    this.code = code;
    Object.setPrototypeOf(this, GeolocationError.prototype);
  }
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
  capturedAt?: number;
}

/**
 * Checks the browser's current geolocation permission state without triggering a prompt.
 * Returns 'granted' | 'prompt' | 'denied' | 'unsupported'.
 */
export async function getGeolocationPermissionState(): Promise<PermissionState | 'unsupported'> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported';
  }
  if (typeof navigator.permissions?.query !== 'function') {
    return 'prompt';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return status.state;
  } catch {
    return 'prompt';
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function mapGeolocationError(err: GeolocationPositionError): GeolocationError {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return new GeolocationError(
        'PERMISSION_DENIED',
        'Location permission was denied. Please allow location access in your browser to record attendance.',
      );
    case err.POSITION_UNAVAILABLE:
      return new GeolocationError(
        'POSITION_UNAVAILABLE',
        'Unable to determine your location. Please ensure location services or GPS are enabled on your device.',
      );
    case err.TIMEOUT:
      return new GeolocationError(
        'TIMEOUT',
        'Location request timed out. Please check your signal and try again.',
      );
    default:
      return new GeolocationError(
        'UNKNOWN',
        'An unexpected error occurred while capturing your location. Please try again.',
      );
  }
}

function requestPositionOnce(options: PositionOptions): Promise<GeoCoordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return reject(
        new GeolocationError('UNSUPPORTED', 'Geolocation is not supported by your browser.'),
      );
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude),
          longitude: Number(pos.coords.longitude),
          accuracy:
            typeof pos.coords.accuracy === 'number' ? Number(pos.coords.accuracy) : undefined,
          capturedAt:
            typeof pos.timestamp === 'number' && pos.timestamp > 0 ? pos.timestamp : Date.now(),
        });
      },
      (err) => reject(mapGeolocationError(err)),
      options,
    );
  });
}

function collectMedianSamples(
  options: PositionOptions,
  targetSamples = 3,
  windowMs = 1800,
): Promise<GeoCoordinates> {
  return new Promise((resolve, reject) => {
    const geo = navigator.geolocation;
    const samples: GeoCoordinates[] = [];
    let settled = false;
    let watchId: number | null = null;
    let pendingClear = false;

    const clearActiveWatch = () => {
      try {
        if (watchId !== null) {
          geo.clearWatch(watchId);
        } else {
          pendingClear = true;
        }
      } catch {
        // Ignore clearWatch errors
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(windowTimer);
      clearActiveWatch();
      const accuracies = samples
        .map((s) => s.accuracy)
        .filter((a): a is number => typeof a === 'number' && Number.isFinite(a));
      const latestTs = samples[samples.length - 1]?.capturedAt ?? Date.now();
      resolve({
        latitude: median(samples.map((s) => s.latitude)),
        longitude: median(samples.map((s) => s.longitude)),
        accuracy: accuracies.length > 0 ? median(accuracies) : undefined,
        capturedAt: latestTs,
      });
    };

    const windowTimer = setTimeout(
      () => {
        if (samples.length > 0) {
          finish();
        } else if (!settled) {
          settled = true;
          clearActiveWatch();
          reject(
            new GeolocationError(
              'TIMEOUT',
              'Location request timed out. Please check your signal and try again.',
            ),
          );
        }
      },
      Math.min(windowMs, options.timeout ?? 10000),
    );

    watchId = geo.watchPosition(
      (pos) => {
        if (settled) return;
        samples.push({
          latitude: Number(pos.coords.latitude),
          longitude: Number(pos.coords.longitude),
          accuracy:
            typeof pos.coords.accuracy === 'number' ? Number(pos.coords.accuracy) : undefined,
          capturedAt:
            typeof pos.timestamp === 'number' && pos.timestamp > 0 ? pos.timestamp : Date.now(),
        });
        if (samples.length >= targetSamples) {
          finish();
        }
      },
      (err) => {
        if (settled) return;
        if (samples.length > 0) {
          finish();
          return;
        }
        settled = true;
        clearTimeout(windowTimer);
        clearActiveWatch();
        reject(mapGeolocationError(err));
      },
      options,
    );
    if (pendingClear && watchId !== null) {
      try {
        geo.clearWatch(watchId);
      } catch {
        // Ignore clearWatch errors
      }
    }
  });
}

/**
 * Captures fresh GPS coordinates using navigator.geolocation (maximumAge: 0).
 * Uses up to 3 watchPosition samples (median smoothing) to filter single-reading GPS jitter,
 * falling back to getCurrentPosition with 1 retry on transient TIMEOUT / POSITION_UNAVAILABLE.
 */
export async function readCurrentPosition(options?: PositionOptions): Promise<GeoCoordinates> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new GeolocationError('UNSUPPORTED', 'Geolocation is not supported by your browser.');
  }

  const effectiveOptions: PositionOptions = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0,
    ...options,
  };

  if (typeof navigator.geolocation.watchPosition === 'function') {
    try {
      return await collectMedianSamples(effectiveOptions);
    } catch (err) {
      if (
        err instanceof GeolocationError &&
        (err.code === 'TIMEOUT' || err.code === 'POSITION_UNAVAILABLE')
      ) {
        return await requestPositionOnce(effectiveOptions);
      }
      throw err;
    }
  }

  try {
    return await requestPositionOnce(effectiveOptions);
  } catch (err) {
    if (
      err instanceof GeolocationError &&
      (err.code === 'TIMEOUT' || err.code === 'POSITION_UNAVAILABLE')
    ) {
      return await requestPositionOnce(effectiveOptions);
    }
    throw err;
  }
}
