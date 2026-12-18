import { createZipArchive, type ZipInputFile } from './zipBuilder.ts';

export interface ApkProjectSpec {
  appName: string;
  packageId: string;
  hostedUrl: string;
  versionName: string;
  versionCode: number;
}

export function buildFreeAndroidApkProjectFiles(spec: ApkProjectSpec): ZipInputFile[] {
  const safeUrl = spec.hostedUrl.replace(/\/$/, '');
  const hostOnly = safeUrl.replace(/^https?:\/\//i, '').split('/')[0];
  const pkgPath = spec.packageId.replace(/\./g, '/');

  const files: Array<{ archivePath: string; text: string }> = [
    {
      archivePath: 'README_BUILD_FREE_APK.md',
      text: `# ${spec.appName} — Free Android APK Builder ($0 Cost)

This self-contained Android APK project wraps your live Blackwing Station 2 hub (${safeUrl}) into a real installable Android \`.apk\` using 100% free tools (no Google Play developer fee, no paid subscriptions).

## Option A — 1-Click Free Cloud APK Build (GitHub Actions, $0)
1. Unzip this folder into a private or public GitHub repository.
2. Open the **Actions** tab and click **Build Blackwing Android APK → Run workflow**.
3. Wait ~2 minutes and download **blackwing-station2-release.apk** from the workflow Artifacts.
4. Copy the \`.apk\` to your Android phone and tap it to install.

## Option B — Build Directly on Your Windows PC ($0)
1. Install free **Java 17 (Temurin)** and **Android Command Line Tools** (or Android Studio).
2. Double-click \`build_blackwing_apk.bat\`.
3. Your installable APK will be created at:
   \`app/build/outputs/apk/debug/app-debug.apk\`

## Option C — Instant Bubblewrap TWA APK ($0)
\`\`\`bash
npm i -g @bubblewrap/cli
bubblewrap init --manifest=${safeUrl}/manifest.webmanifest
bubblewrap build
\`\`\`

## Shared Auth & Live Sync
- Uses your exact Station 2 URL (${safeUrl}) so Google Owner sign-in, approved Editors, live SSE map sync, push alerts, and $0 spend locks stay 100% synchronized between PC, Web, iPhone PWA, and Android APK.
`,
    },
    {
      archivePath: 'twa-manifest.json',
      text: JSON.stringify(
        {
          packageId: spec.packageId,
          host: hostOnly,
          name: spec.appName,
          launcherName: 'Blackwing 2',
          display: 'standalone',
          themeColor: '#ea580c',
          navigationColor: '#09090b',
          backgroundColor: '#09090b',
          enableNotifications: true,
          startUrl: '/',
          webManifestUrl: `${safeUrl}/manifest.webmanifest`,
          appVersionName: spec.versionName,
          appVersionCode: spec.versionCode,
          fallbackType: 'customtabs',
          milestone10SyncEndpoint: `${safeUrl}/api/milestone10/mobile/sync`,
        },
        null,
        2,
      ),
    },
    {
      archivePath: 'milestone10-mobile-sync.json',
      text: JSON.stringify(
        {
          hubUrl: safeUrl,
          revision: 'station2-2.8.0-m10',
          syncEndpoint: `${safeUrl}/api/milestone10/mobile/sync`,
          betaDownloadsEndpoint: `${safeUrl}/api/milestone10/game/packages/godot-m9/download`,
          interventionOnlyAlerts: true,
          features: [
            'game_readiness_notifications',
            'agent_activity_and_live_builds',
            'approved_pc_bridge_controls',
            'sha256_verified_beta_downloads',
          ],
        },
        null,
        2,
      ),
    },
    {
      archivePath: 'settings.gradle',
      text: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "BlackwingStation2"
include(":app")
`,
    },
    {
      archivePath: 'build.gradle',
      text: `plugins {
    id 'com.android.application' version '8.5.2' apply false
}
`,
    },
    {
      archivePath: 'gradle.properties',
      text: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
`,
    },
    {
      archivePath: 'app/build.gradle',
      text: `plugins {
    id 'com.android.application'
}

android {
    namespace '${spec.packageId}'
    compileSdk 35

    defaultConfig {
        applicationId '${spec.packageId}'
        minSdk 26
        targetSdk 35
        versionCode ${spec.versionCode}
        versionName '${spec.versionName}'
        buildConfigField "String", "BLACKWING_HUB_URL", "\\"${safeUrl}\\""
    }

    buildFeatures {
        buildConfig true
    }

    buildTypes {
        release {
            minifyEnabled false
            signingConfig signingConfigs.debug
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'androidx.browser:browser:1.8.0'
    implementation 'androidx.swiperefreshlayout:swiperefreshlayout:1.1.0'
}
`,
    },
    {
      archivePath: 'app/src/main/AndroidManifest.xml',
      text: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:allowBackup="true"
        android:label="${spec.appName}"
        android:supportsRtl="true"
        android:theme="@style/Theme.AppCompat.NoActionBar"
        android:usesCleartextTraffic="false">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    },
    {
      archivePath: `app/src/main/java/${pkgPath}/MainActivity.java`,
      text: `package ${spec.packageId};

import android.annotation.SuppressLint;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.appcompat.app.AppCompatActivity;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private SwipeRefreshLayout swipeRefresh;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        swipeRefresh = new SwipeRefreshLayout(this);
        webView = new WebView(this);
        swipeRefresh.addView(webView);
        setContentView(swipeRefresh);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost() != null ? uri.getHost() : "";
                // Open Google OAuth sign-in cleanly in Chrome Custom Tab so Firebase Auth succeeds
                if (host.contains("accounts.google.com") || host.contains("firebaseapp.com")) {
                    CustomTabsIntent tabs = new CustomTabsIntent.Builder().build();
                    tabs.launchUrl(MainActivity.this, uri);
                    return true;
                }
                if (host.equals("${hostOnly}")) {
                    return false;
                }
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                swipeRefresh.setRefreshing(false);
            }
        });

        swipeRefresh.setOnRefreshListener(() => webView.reload());
        webView.loadUrl(BuildConfig.BLACKWING_HUB_URL);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
`,
    },
    {
      archivePath: '.github/workflows/build-blackwing-apk.yml',
      text: `name: Build Blackwing Android APK (Free)

on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: android-actions/setup-android@v3
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'
      - name: Build Debug & Release APKs
        run: gradle assembleDebug assembleRelease
      - name: Upload Installable Blackwing APK
        uses: actions/upload-artifact@v4
        with:
          name: blackwing-station2-apk
          path: app/build/outputs/apk/**/*.apk
`,
    },
    {
      archivePath: 'build_blackwing_apk.bat',
      text: `@echo off
REM Blackwing Station 2 — Free Local Android APK Builder ($0)
setlocal
echo Building Blackwing Station 2 Android APK for ${safeUrl} ...
where gradle >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo Gradle not found in PATH. Install free Gradle 8.7 + Java 17 OR push this folder to GitHub and click "Run workflow" for a free cloud APK build!
  pause
  exit /b 1
)
gradle assembleDebug
if %ERRORLEVEL% EQU 0 (
  echo.
  echo SUCCESS! Installable APK ready at:
  echo   app\\build\\outputs\\apk\\debug\\app-debug.apk
)
pause
`,
    },
  ];

  return files.map((f) => ({
    archivePath: f.archivePath,
    content: Buffer.from(f.text, 'utf8'),
  }));
}

export function buildFreeAndroidApkProjectZip(spec: ApkProjectSpec): Buffer {
  return createZipArchive(buildFreeAndroidApkProjectFiles(spec));
}
