package com.abraxas.seeker.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class AssessRequest(val mint: String)

@Serializable
data class AssessmentResponse(
    val success: Boolean? = null,
    val mint: String,
    val assessment: AssessmentBody,
    val evidence: EvidenceSummary,
    val portable_evidence: PortableEvidence? = null,
    val verification_options: VerificationOptions,
    val error: String? = null,
)

@Serializable
data class AssessmentBody(
    val decision: String,
    val summary: String,
    val findings: List<String> = emptyList(),
    val limitations: List<String> = emptyList(),
    val evidence_quality: String? = null,
    val policy_version: String? = null,
    val label: String,
)

@Serializable
data class EvidenceSummary(
    val digest: String,
    val entry_count: Int? = null,
    val timestamp: String? = null,
)

@Serializable
data class VerificationOptions(
    val can_verify_evidence: Boolean? = null,
    val receipt_issuance_status: String,
)

@Serializable
data class PortableEvidence(
    val schema_version: String? = null,
    val mint_address: String? = null,
    val network: String? = null,
    val evidence_commitment: EvidenceCommitment? = null,
    val evidence_manifest: List<JsonElement>? = null,
    val source_application: String? = null,
    val attribution: String? = null,
)

@Serializable
data class EvidenceCommitment(
    val schema: String? = null,
    val digest: String,
    val entry_count: Int? = null,
    val computed_at: String? = null,
)

@Serializable
data class ApiErrorBody(
    val error: String? = null,
    val message: String? = null,
)

/** Nested Vercel Deployment Protection / SSO body shape. */
@Serializable
data class VercelProtectionError(
    val error: VercelProtectionErrorInner? = null,
    val message: String? = null,
)

@Serializable
data class VercelProtectionErrorInner(
    val message: String? = null,
    val code: String? = null,
)

enum class JourneyStage {
    Connect,
    Assess,
    Review,
    Sign,
    Done,
}
