package com.abraxas.seeker.wallet

import android.net.Uri
import com.abraxas.seeker.BuildConfig
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender
import com.solana.mobilewalletadapter.clientlib.ConnectionIdentity
import com.solana.mobilewalletadapter.clientlib.MobileWalletAdapter
import com.solana.mobilewalletadapter.clientlib.TransactionResult
import com.funkatronics.encoders.Base58

data class ConnectedWallet(
    val publicKeyBase58: String,
    val accountLabel: String?,
    val authToken: String?,
)

data class SignedAcknowledgment(
    val walletBase58: String,
    val messageUtf8: String,
    val signatureHex: String,
)

/**
 * Thin gateway over Solana Mobile Wallet Adapter.
 * Connect = session authorization with a local MWA wallet.
 * Sign = message signing for digest acknowledgment (not issuer receipt).
 */
class MwaWalletGateway(
    private val identityName: String = BuildConfig.IDENTITY_NAME,
    private val identityUri: Uri = Uri.parse(BuildConfig.IDENTITY_URI),
    private val iconUri: Uri = Uri.parse("favicon.ico"),
) {
    private val adapter = MobileWalletAdapter(
        connectionIdentity = ConnectionIdentity(
            identityUri = identityUri,
            iconUri = iconUri,
            identityName = identityName,
        ),
    )

    suspend fun connect(sender: ActivityResultSender): Result<ConnectedWallet> {
        return when (val result = adapter.connect(sender)) {
            is TransactionResult.Success -> {
                val account = result.authResult.accounts.firstOrNull()
                    ?: return Result.failure(IllegalStateException("Wallet returned no accounts"))
                val pubkey = Base58.encodeToString(account.publicKey)
                Result.success(
                    ConnectedWallet(
                        publicKeyBase58 = pubkey,
                        accountLabel = account.accountLabel,
                        authToken = result.authResult.authToken,
                    ),
                )
            }
            is TransactionResult.NoWalletFound ->
                Result.failure(
                    IllegalStateException(
                        "No MWA-compatible wallet found. Install Seed Vault Wallet (Seeker) or another MWA wallet.",
                    ),
                )
            is TransactionResult.Failure ->
                Result.failure(result.e ?: IllegalStateException(result.message.ifBlank { "Wallet connection failed" }))
        }
    }

    suspend fun signDigestAcknowledgment(
        sender: ActivityResultSender,
        walletBase58: String,
        mint: String,
        digest: String,
    ): Result<SignedAcknowledgment> {
        val message = SigningMessage.build(walletBase58, mint, digest)
        val messageBytes = message.toByteArray(Charsets.UTF_8)

        return when (
            val result = adapter.transact(sender) { authResult ->
                val account = authResult.accounts.firstOrNull()
                    ?: error("Wallet returned no accounts for signing")
                signMessagesDetached(
                    messages = arrayOf(messageBytes),
                    addresses = arrayOf(account.publicKey),
                )
            }
        ) {
            is TransactionResult.Success -> {
                // MWA 2.0.3: Success.payload is SignMessagesResult (messages[].signatures[][])
                val signed = result.payload.messages.firstOrNull()?.signatures?.firstOrNull()
                    ?: return Result.failure(IllegalStateException("Wallet returned no signature"))
                Result.success(
                    SignedAcknowledgment(
                        walletBase58 = walletBase58,
                        messageUtf8 = message,
                        signatureHex = signed.toHexLower(),
                    ),
                )
            }
            is TransactionResult.NoWalletFound ->
                Result.failure(IllegalStateException("No MWA-compatible wallet found for signing"))
            is TransactionResult.Failure ->
                Result.failure(result.e ?: IllegalStateException(result.message.ifBlank { "Message signing failed or was rejected" }))
        }
    }
}
