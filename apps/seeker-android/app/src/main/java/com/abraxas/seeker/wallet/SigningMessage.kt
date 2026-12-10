package com.abraxas.seeker.wallet

/**
 * Wallet acknowledgment over the unsigned evidence digest.
 * This is wallet authentication of observation — not issuer authorization / receipt issuance.
 */
object SigningMessage {
    const val DOMAIN = "abraxas:seeker-token-trust:v1"

    fun build(walletBase58: String, mint: String, digest: String): String =
        buildString {
            append(DOMAIN).append('\n')
            append("wallet=").append(walletBase58).append('\n')
            append("mint=").append(mint).append('\n')
            append("digest=").append(digest).append('\n')
            append("receipt=unsigned").append('\n')
        }

    fun toBytes(walletBase58: String, mint: String, digest: String): ByteArray =
        build(walletBase58, mint, digest).toByteArray(Charsets.UTF_8)
}

fun ByteArray.toHexLower(): String =
    joinToString("") { each -> "%02x".format(each) }
