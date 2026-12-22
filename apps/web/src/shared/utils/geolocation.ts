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
      (err) => {
        switch (err.code) {
          case err.PERMISSION_DENIED:
            reject(
              new GeolocationError(
                'PERMISSION_DENIED',
                'Location permission was denied. Please allow location access in your browser to record attendance.',
              ),
            );
            break;
          case err.POSITION_UNAVAILABLE:
            reject(
              new GeolocationError(
                'POSITION_UNAVAILABLE',
                'Unable to determine your location. Please ensure location services or GPS are enabled on your device.',
              ),
            );
            break;
          case err.TIMEOUT:
            reject(
              new GeolocationError(
                'TIMEOUT',
                'Location request timed out. Please check your signal and try again.',
              ),
            );
            break;
          default:
            reject(
              new GeolocationError(
                'UNKNOWN',
                'An unexpected error occurred while capturing your location. Please try again.',
              ),
            );
            break;
        }
      },
      options,
    );
  });
}

/**
 * Captures fresh GPS coordinates using navigator.geolocation (maximumAge: 0).
 * Retries once on transient TIMEOUT or POSITION_UNAVAILABLE errors.
 */
export async function readCurrentPosition(options?: PositionOptions): Promise<GeoCoordinates> {
  const effectiveOptions: PositionOptions = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0,
    ...options,
  };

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
