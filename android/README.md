# FileYao Android

This is a native Android WebView shell for `https://fileyao.jenseny.cn`.

- `applicationId`: `com.github.jensenyao.fileyao`
- Version: `1.0.0` / `1`
- Minimum SDK: 26
- Permissions: `android.permission.INTERNET`; `android.permission.CAMERA` is requested only after tapping the scan button.

Build with JDK 17 and Android SDK 36:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot'
$env:ANDROID_HOME = 'C:\Users\18052\AppData\Local\Android\Sdk'
./gradlew.bat assembleDebug
```

The debug APK is for preview/testing. Before publishing to Google Play or another store, create and back up a release keystore, then configure a release signing block without committing the keystore or passwords.
