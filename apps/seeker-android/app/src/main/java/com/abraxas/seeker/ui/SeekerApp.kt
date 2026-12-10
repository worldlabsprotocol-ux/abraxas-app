package com.abraxas.seeker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.abraxas.seeker.data.JourneyStage
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender

private val Violet = Color(0xFF7C3AED)
private val Emerald = Color(0xFF059669)
private val Amber = Color(0xFFFBBF24)
private val Panel = Color(0xFF12121A)

@Composable
fun SeekerApp(
    sender: ActivityResultSender,
    viewModel: SeekerViewModel = viewModel(),
) {
    val state by viewModel.state.collectAsState()
    MaterialTheme(colorScheme = darkColorScheme(primary = Violet, background = Color(0xFF0B0B0F))) {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    "SEEKER MOBILE · SUPERTEAM",
                    style = MaterialTheme.typography.labelSmall,
                    color = Color(0xFFC4B5FD),
                )
                Text(
                    "Wallet-signed Token Trust",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = Color.White,
                )
                Text(
                    "Native Android journey. Calls Abraxas assess API (CoinGecko + Solana). " +
                        "Wallet signature acknowledges the unsigned digest — it is not an issuer receipt.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFF9CA3AF),
                )
                Text(
                    "API: ${state.apiBaseUrl}",
                    style = MaterialTheme.typography.labelSmall,
                    fontFamily = FontFamily.Monospace,
                    color = Color(0xFF6B7280),
                )

                state.error?.let { ErrorPanel(it) }
                state.statusLine?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = Color(0xFFA78BFA))
                }

                when (state.stage) {
                    JourneyStage.Connect -> {
                        PrimaryButton(
                            label = if (state.busy) "Connecting…" else "Connect MWA wallet",
                            enabled = !state.busy,
                            onClick = { viewModel.connectWallet(sender) },
                        )
                    }
                    JourneyStage.Assess, JourneyStage.Review, JourneyStage.Sign, JourneyStage.Done -> {
                        state.wallet?.let { wallet ->
                            InfoPanel(title = "Connected wallet (session)") {
                                Mono(wallet.publicKeyBase58)
                                Text(
                                    "Connection ≠ authorization. No issuer Authority/Continuity claim.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFF9CA3AF),
                                )
                            }
                        }

                        if (state.stage == JourneyStage.Assess || state.stage == JourneyStage.Review) {
                            OutlinedTextField(
                                value = state.mint,
                                onValueChange = viewModel::updateMint,
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Solana mint") },
                                enabled = !state.busy && state.stage == JourneyStage.Assess,
                                singleLine = true,
                                colors = fieldColors(),
                            )
                        }

                        if (state.stage == JourneyStage.Assess) {
                            PrimaryButton(
                                label = if (state.busy) "Assessing…" else "Run Token Trust Check",
                                enabled = !state.busy,
                                onClick = viewModel::runAssessment,
                            )
                        }
                    }
                }

                state.assessment?.let { assessment ->
                    AssessmentPanel(assessment)
                    if (state.stage == JourneyStage.Review) {
                        PrimaryButton(
                            label = "Continue to wallet acknowledgment",
                            enabled = !state.busy,
                            onClick = viewModel::proceedToSign,
                            color = Emerald,
                        )
                    }
                }

                if (state.stage == JourneyStage.Sign) {
                    PrimaryButton(
                        label = if (state.busy) "Awaiting wallet…" else "Sign digest acknowledgment",
                        enabled = !state.busy,
                        onClick = { viewModel.signAcknowledgment(sender) },
                        color = Emerald,
                    )
                }

                state.signature?.let { signed ->
                    InfoPanel(title = "Wallet acknowledgment (local)") {
                        Text("Message domain: abraxas:seeker-token-trust:v1", color = Color(0xFFD1D5DB), style = MaterialTheme.typography.bodySmall)
                        Spacer(Modifier.height(6.dp))
                        Text("Signature (hex)", color = Color(0xFF9CA3AF), style = MaterialTheme.typography.labelSmall)
                        Mono(signed.signatureHex)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "Proves the connected wallet signed the digest message. " +
                                "Receipt status remains Assessment Unsigned until issuer-authorized issuance.",
                            style = MaterialTheme.typography.labelSmall,
                            color = Amber,
                        )
                    }
                    PrimaryButton(
                        label = "Assess another mint",
                        enabled = !state.busy,
                        onClick = viewModel::resetToAssess,
                    )
                }
            }
        }
    }
}

@Composable
private fun AssessmentPanel(assessment: com.abraxas.seeker.data.AssessmentResponse) {
    InfoPanel(title = assessment.assessment.label) {
        Text(assessment.assessment.summary, color = Color(0xFFD1D5DB), style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(8.dp))
        Text(
            "Receipt: ${assessment.verification_options.receipt_issuance_status} · Assessment Unsigned",
            color = Amber,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(8.dp))
        Text("Evidence digest", color = Color(0xFF9CA3AF), style = MaterialTheme.typography.labelSmall)
        Mono(assessment.evidence.digest)

        val market = assessment.assessment.findings.filter { it.startsWith("[Market]") }
        val onchain = assessment.assessment.findings.filter { it.startsWith("[On-chain]") }
        if (market.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Text("Market observations (CoinGecko)", color = Color(0xFF34D399), style = MaterialTheme.typography.labelMedium)
            market.take(6).forEach { Text(it, color = Color(0xFFD1D5DB), style = MaterialTheme.typography.bodySmall) }
        }
        if (onchain.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Text("On-chain evidence (Solana RPC)", color = Color(0xFF60A5FA), style = MaterialTheme.typography.labelMedium)
            onchain.take(6).forEach { Text(it, color = Color(0xFFD1D5DB), style = MaterialTheme.typography.bodySmall) }
        }
        val proxy = assessment.assessment.limitations.filter {
            it.contains("liquidity proxy", ignoreCase = true) || it.contains("DEX", ignoreCase = true)
        }
        if (proxy.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Text("Liquidity proxy disclaimer", color = Color(0xFFF472B6), style = MaterialTheme.typography.labelMedium)
            proxy.take(2).forEach { Text(it, color = Color(0xFFD1D5DB), style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
private fun InfoPanel(title: String, content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Panel, RoundedCornerShape(12.dp))
            .padding(14.dp),
    ) {
        Text(title, color = Color(0xFFE9D5FF), fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(8.dp))
        content()
    }
}

@Composable
private fun ErrorPanel(message: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0x33EF4444), RoundedCornerShape(10.dp))
            .padding(12.dp),
    ) {
        Text(message, color = Color(0xFFFECACA), style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun Mono(text: String) {
    Text(
        text,
        fontFamily = FontFamily.Monospace,
        style = MaterialTheme.typography.labelSmall,
        color = Color(0xFFD1D5DB),
    )
}

@Composable
private fun PrimaryButton(
    label: String,
    enabled: Boolean,
    onClick: () -> Unit,
    color: Color = Violet,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth().height(48.dp),
        colors = ButtonDefaults.buttonColors(containerColor = color, disabledContainerColor = color.copy(alpha = 0.4f)),
        shape = RoundedCornerShape(12.dp),
    ) {
        Text(label, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedTextColor = Color.White,
    unfocusedTextColor = Color.White,
    focusedBorderColor = Violet,
    unfocusedBorderColor = Color(0xFF374151),
    focusedLabelColor = Color(0xFFC4B5FD),
    unfocusedLabelColor = Color(0xFF9CA3AF),
    cursorColor = Violet,
)
