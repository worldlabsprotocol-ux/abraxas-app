package com.abraxas.seeker

import com.abraxas.seeker.data.TokenTrustApi
import org.junit.Assert.assertTrue
import org.junit.Test

class TokenTrustApiErrorTest {
    @Test
    fun formatsVercelProtection401() {
        val body =
            """{"error":{"message":"Protected deployment","code":"401"},"message":"Protected by Vercel Authentication"}"""
        val msg = TokenTrustApi.formatHttpError(401, body)
        assertTrue(msg.contains("Deployment Protection"))
        assertTrue(msg.contains("abraxasProtectionBypass") || msg.contains("VERCEL_PROTECTION_BYPASS"))
    }

    @Test
    fun formatsPlainApiError() {
        val msg = TokenTrustApi.formatHttpError(503, """{"error":"Token Trust Check unavailable"}""")
        assertTrue(msg.contains("unavailable"))
    }
}
