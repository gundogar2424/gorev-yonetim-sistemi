plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appBuild = (System.getenv("APP_BUILD") ?: "1").toIntOrNull() ?: 1

android {
    namespace = "com.videoindir.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.videoindir.app"
        minSdk = 29
        targetSdk = 34
        versionCode = appBuild
        versionName = "1.0.$appBuild"
        // Telefonlar arm64. CI'daki emülatör testi APP_ABI=x86_64 ile derler.
        ndk { abiFilters += (System.getenv("APP_ABI") ?: "arm64-v8a") }
    }

    // Sabit imza: güncellemeler eskisinin üstüne kurulabilsin.
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // yt-dlp'nin Python ve ffmpeg dosyaları çalıştırılabilmek için diske açılmalı.
    packaging { jniLibs { useLegacyPackaging = true } }
}

dependencies {
    implementation("io.github.junkfood02.youtubedl-android:library:0.18.1")
    implementation("io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1")
}
