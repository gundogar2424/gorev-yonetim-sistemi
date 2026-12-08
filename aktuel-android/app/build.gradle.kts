plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// CI'da APP_BUILD ile her derlemede artan sürüm numarası gelir.
val appBuild = (System.getenv("APP_BUILD") ?: "1").toIntOrNull() ?: 1

android {
    namespace = "com.aktuelbrosur.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.aktuelbrosur.app"
        minSdk = 26
        targetSdk = 34
        versionCode = appBuild
        versionName = "1.8.0"
        vectorDrawables { useSupportLibrary = true }
    }

    // Sabit imza: güncellemeler eski sürümün üstüne kurulabilsin.
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release { isMinifyEnabled = false }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    packaging {
        resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.09.03")
    implementation(composeBom)

    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.6")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.6")

    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    // HTML sayfalarını okumak için
    implementation("org.jsoup:jsoup:1.18.1")
    // Ürün resimlerini göstermek için
    implementation("io.coil-kt:coil-compose:2.7.0")
}
