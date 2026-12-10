// Adds the Google Maps key for Android maps when GOOGLE_MAPS_ANDROID_KEY is set on EAS.
// Without it the app shows "Show on map" and "Directions" buttons instead of a built-in map.
module.exports = ({ config }) => {
  const key = process.env.GOOGLE_MAPS_ANDROID_KEY;
  if (!key) return config;
  return {
    ...config,
    android: { ...config.android, config: { ...(config.android?.config ?? {}), googleMaps: { apiKey: key } } },
  };
};
