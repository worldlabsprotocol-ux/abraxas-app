package com.abraxas.seeker

import com.abraxas.seeker.wallet.SigningMessage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SigningMessageTest {
    @Test
    fun buildsCanonicalAcknowledgmentMessage() {
        val msg = SigningMessage.build(
            walletBase58 = "Wallet111111111111111111111111111111111",
            mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            digest = "abc123",
        )
        assertEquals(
            """
            abraxas:seeker-token-trust:v1
            wallet=Wallet111111111111111111111111111111111
            mint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
            digest=abc123
            receipt=unsigned
            """.trimIndent() + "\n",
            msg,
        )
        assertTrue(msg.contains("receipt=unsigned"))
    }
}
