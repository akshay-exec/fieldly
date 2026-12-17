import * as Location from 'expo-location';

export interface CapturedGpsReading {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAtIso: string;
}

/**
 * Captures a single foreground GPS fix during Punch IN.
 *
 * PRIVACY: Fieldly intentionally does NOT use continuous or background tracking.
 */
export async function captureCurrentLocation(): Promise<CapturedGpsReading> {
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    throw new Error('Location services (GPS) are turned off. Please enable GPS and retry.');
  }

  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error('Location permission is required to verify you are at the customer premises.');
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.BestForNavigation,
  });

  const accuracyMeters = position.coords.accuracy;
  if (accuracyMeters == null || accuracyMeters < 0) {
    throw new Error('Your device did not report GPS accuracy. Please wait a moment and try again.');
  }

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters,
    capturedAtIso: new Date(position.timestamp).toISOString(),
  };
}
