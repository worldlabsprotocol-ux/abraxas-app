plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "com.abraxas.seeker"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.abraxas.seeker"
        minSdk = 31
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0-seeker"

        // Preview default — override with -PabraxasApiBaseUrl=...
        val apiBase = (project.findProperty("abraxasApiBaseUrl") as String?)
            ?: "https://abraxas-1n2qjzov7-worldlabsprotocol-uxs-projects.vercel.app"
        // Optional Vercel Deployment Protection bypass (Preview only). Pass via
        // -PabraxasProtectionBypass=... or env VERCEL_PROTECTION_BYPASS. Never commit the value.
        val protectionBypass = (project.findProperty("abraxasProtectionBypass") as String?)
            ?: System.getenv("VERCEL_PROTECTION_BYPASS")
            ?: System.getenv("VERCEL_AUTOMATION_BYPASS_SECRET")
            ?: ""
        buildConfigField("String", "API_BASE_URL", "\"${apiBase.trimEnd('/')}\"")
        buildConfigField("String", "PROTECTION_BYPASS", "\"${protectionBypass.replace("\"", "\\\"")}\"")
        buildConfigField("String", "IDENTITY_URI", "\"https://abraxasworld.xyz\"")
        buildConfigField("String", "IDENTITY_NAME", "\"Abraxas Seeker Token Trust\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    debugImplementation("androidx.compose.ui:ui-tooling")

    // Solana Mobile Wallet Adapter 2.x
    implementation("com.solanamobile:mobile-wallet-adapter-clientlib-ktx:2.0.3")
    implementation("io.github.funkatronics:multimult:0.2.3")

    // Networking / JSON
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
}
