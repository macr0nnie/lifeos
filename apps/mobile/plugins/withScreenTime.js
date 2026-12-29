const { withAndroidManifest, withMainApplication, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

module.exports = function withScreenTime(config) {
  config = withAndroidManifest(config, config => {
    const permissions = config.modResults.manifest['uses-permission'] ??= [];
    if (!permissions.some(p => p.$['android:name'] === 'android.permission.PACKAGE_USAGE_STATS')) permissions.push({ $:{'android:name':'android.permission.PACKAGE_USAGE_STATS'} });
    return config;
  });
  config = withMainApplication(config, config => {
    const file = config.modResults;
    if (file.language !== 'kt') throw new Error('LifeOS screen-time plugin expects Kotlin MainApplication');
    if (!file.contents.includes('add(ScreenTimePackage())')) {
      const marker = /PackageList\(this\)\.packages\.apply\s*\{/;
      if (!marker.test(file.contents)) throw new Error('LifeOS: could not locate ReactPackage registration');
      file.contents = file.contents.replace(marker, '$&\n              add(ScreenTimePackage())');
    }
    return config;
  });
  return withDangerousMod(config, ['android', async config => {
    const destination = path.join(config.modRequest.platformProjectRoot,'app','src','main','java','com','macr0nnie','lifeos');
    fs.mkdirSync(destination,{recursive:true});
    fs.copyFileSync(path.join(__dirname,'ScreenTimePackage.kt'),path.join(destination,'ScreenTimePackage.kt'));
    return config;
  }]);
};