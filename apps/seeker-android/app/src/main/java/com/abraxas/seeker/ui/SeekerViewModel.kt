package com.abraxas.seeker.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.abraxas.seeker.BuildConfig
import com.abraxas.seeker.data.AssessmentResponse
import com.abraxas.seeker.data.JourneyStage
import com.abraxas.seeker.data.TokenTrustApi
import com.abraxas.seeker.wallet.ConnectedWallet
import com.abraxas.seeker.wallet.MwaWalletGateway
import com.abraxas.seeker.wallet.SignedAcknowledgment
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class SeekerUiState(
    val stage: JourneyStage = JourneyStage.Connect,
    val mint: String = DEFAULT_USDC_MINT,
    val apiBaseUrl: String = BuildConfig.API_BASE_URL,
    val wallet: ConnectedWallet? = null,
    val assessment: AssessmentResponse? = null,
    val signature: SignedAcknowledgment? = null,
    val busy: Boolean = false,
    val error: String? = null,
    val statusLine: String? = null,
) {
    companion object {
        const val DEFAULT_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
    }
}

class SeekerViewModel(
    private val api: TokenTrustApi = TokenTrustApi(),
    private val walletGateway: MwaWalletGateway = MwaWalletGateway(),
) : ViewModel() {
    private val _state = MutableStateFlow(SeekerUiState())
    val state: StateFlow<SeekerUiState> = _state.asStateFlow()

    fun updateMint(value: String) {
        _state.update { it.copy(mint = value, error = null) }
    }

    fun connectWallet(sender: ActivityResultSender) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null, statusLine = "Opening MWA wallet…") }
            walletGateway.connect(sender)
                .onSuccess { wallet ->
                    _state.update {
                        it.copy(
                            busy = false,
                            wallet = wallet,
                            stage = JourneyStage.Assess,
                            statusLine = "Wallet connected (session only — not an issuer authorization)",
                        )
                    }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(busy = false, error = err.message ?: "Wallet connection failed", statusLine = null)
                    }
                }
        }
    }

    fun runAssessment() {
        val mint = _state.value.mint.trim()
        if (mint.length < 32) {
            _state.update { it.copy(error = "Enter a valid Solana mint address") }
            return
        }
        viewModelScope.launch {
            _state.update {
                it.copy(busy = true, error = null, statusLine = "Calling Abraxas Token Trust Check…", assessment = null, signature = null)
            }
            api.assess(mint)
                .onSuccess { response ->
                    _state.update {
                        it.copy(
                            busy = false,
                            assessment = response,
                            stage = JourneyStage.Review,
                            statusLine = "Assessment received — still Assessment Unsigned",
                        )
                    }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(busy = false, error = err.message ?: "Assessment failed", statusLine = null)
                    }
                }
        }
    }

    fun proceedToSign() {
        if (_state.value.assessment == null || _state.value.wallet == null) return
        _state.update { it.copy(stage = JourneyStage.Sign, error = null) }
    }

    fun signAcknowledgment(sender: ActivityResultSender) {
        val wallet = _state.value.wallet
        val assessment = _state.value.assessment
        if (wallet == null || assessment == null) {
            _state.update { it.copy(error = "Connect a wallet and run an assessment first") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null, statusLine = "Requesting wallet signature…") }
            walletGateway.signDigestAcknowledgment(
                sender = sender,
                walletBase58 = wallet.publicKeyBase58,
                mint = assessment.mint,
                digest = assessment.evidence.digest,
            ).onSuccess { signed ->
                _state.update {
                    it.copy(
                        busy = false,
                        signature = signed,
                        stage = JourneyStage.Done,
                        statusLine = "Wallet acknowledgment recorded locally (not an issuer receipt)",
                    )
                }
            }.onFailure { err ->
                _state.update {
                    it.copy(busy = false, error = err.message ?: "Signing failed", statusLine = null)
                }
            }
        }
    }

    fun resetToAssess() {
        _state.update {
            it.copy(
                stage = if (it.wallet != null) JourneyStage.Assess else JourneyStage.Connect,
                assessment = null,
                signature = null,
                error = null,
                statusLine = null,
            )
        }
    }
}
