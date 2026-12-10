package com.abraxas.seeker.data

import com.abraxas.seeker.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class TokenTrustApi(
    private val baseUrl: String = BuildConfig.API_BASE_URL,
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build(),
    private val json: Json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    },
) {
    suspend fun assess(mint: String): Result<AssessmentResponse> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = json.encodeToString(AssessRequest(mint = mint.trim()))
            val builder = Request.Builder()
                .url("${baseUrl.trimEnd('/')}/api/token-trust-check/assess")
                .post(payload.toRequestBody(JSON))
                .header("Accept", "application/json")
                .header("Content-Type", "application/json")
                .header("User-Agent", "AbraxasSeekerAndroid/${BuildConfig.VERSION_NAME}")
            // Preview Deployment Protection only — empty in default committed builds.
            val bypass = BuildConfig.PROTECTION_BYPASS.trim()
            if (bypass.isNotEmpty()) {
                builder.header("x-vercel-protection-bypass", bypass)
            }
            val request = builder.build()

            client.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw IllegalStateException(formatHttpError(response.code, body))
                }
                json.decodeFromString<AssessmentResponse>(body)
            }
        }
    }

    companion object {
        private val JSON = "application/json; charset=utf-8".toMediaType()
        private val errorJson = Json { ignoreUnknownKeys = true; isLenient = true }

        fun formatHttpError(code: Int, body: String): String {
            val api = runCatching { errorJson.decodeFromString<ApiErrorBody>(body) }.getOrNull()
            if (!api?.error.isNullOrBlank()) return api!!.error!!
            if (!api?.message.isNullOrBlank()) return api!!.message!!
            val vercel = runCatching { errorJson.decodeFromString<VercelProtectionError>(body) }.getOrNull()
            val vercelMsg = vercel?.error?.message ?: vercel?.message
            if (!vercelMsg.isNullOrBlank()) {
                if (code == 401 && vercelMsg.contains("Protected", ignoreCase = true)) {
                    return "Preview Deployment Protection blocked this call (HTTP 401). " +
                        "Rebuild with -PabraxasProtectionBypass=… or VERCEL_PROTECTION_BYPASS set, " +
                        "or open the Preview host after Vercel SSO in a browser session that shares the network path."
                }
                return "$vercelMsg (HTTP $code)"
            }
            return "Assessment failed (HTTP $code)"
        }
    }
}
