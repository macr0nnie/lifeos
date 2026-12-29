const { withAndroidManifest, withMainApplication, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
module.exports = function withAppUpdate(config) {
  config = withAndroidManifest(config, config => {
    const manifest = config.modResults.manifest;
    const permissions = manifest['uses-permission'] ??= [];
    if (!permissions.some(p => p.$['android:name'] === 'android.permission.REQUEST_INSTALL_PACKAGES')) permissions.push({ $:{'android:name':'android.permission.REQUEST_INSTALL_PACKAGES'} });
    const app = manifest.application[0];
    const providers = app.provider ??= [];
    if (!providers.some(p => p.$['android:authorities'] === 'com.macr0nnie.lifeos.updates')) {
      providers.push({$:{'android:name':'androidx.core.content.FileProvider','android:authorities':'com.macr0nnie.lifeos.updates','android:exported':'false','android:grantUriPermissions':'true'},'meta-data':[{$:{'android:name':'android.support.FILE_PROVIDER_PATHS','android:resource':'@xml/lifeos_update_paths'}}]});
    }
    return config;
  });
  config = withMainApplication(config, config => {
    const file = config.modResults;
    if (file.language !== 'kt') throw new Error('LifeOS updater expects Kotlin MainApplication');
    if (!file.contents.includes('add(AppUpdatePackage())')) {
      const marker = /PackageList\(this\)\.packages\.apply\s*\{/;
      if (!marker.test(file.contents)) throw new Error('Could not locate ReactPackage registration');
      file.contents = file.contents.replace(marker, '$&\n              add(AppUpdatePackage())');
    }
    return config;
  });
  return withDangerousMod(config, ['android', async config => {
    const base=path.join(config.modRequest.platformProjectRoot,'app','src','main');
    const dest=path.join(base,'java','com','macr0nnie','lifeos');
    fs.mkdirSync(dest,{recursive:true});fs.copyFileSync(path.join(__dirname,'AppUpdatePackage.kt'),path.join(dest,'AppUpdatePackage.kt'));
    const xml=path.join(base,'res','xml');fs.mkdirSync(xml,{recursive:true});
    fs.writeFileSync(path.join(xml,'lifeos_update_paths.xml'),'<paths xmlns:android="http://schemas.android.com/apk/res/android"><cache-path name="lifeos_updates" path="lifeos-updates/" /></paths>');
    return config;
  }]);
};
