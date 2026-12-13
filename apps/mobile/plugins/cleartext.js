// The demo API is plain http on the local network. Release builds block that
// unless the manifest allows it (Expo Go and debug builds already do).
const { withAndroidManifest } = require("expo/config-plugins");

module.exports = (config) =>
  withAndroidManifest(config, (cfg) => {
    cfg.modResults.manifest.application[0].$["android:usesCleartextTraffic"] = "true";
    return cfg;
  });
