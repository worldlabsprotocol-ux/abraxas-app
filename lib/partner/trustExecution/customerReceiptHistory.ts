export type CustomerReceiptSummary = {
  id: string;
  challenge_id: string;
  action: string;
  decision: "approved" | "denied" | "manual_review";
  status: "recorded" | "expired" | "revoked";
  recorded_at: string;
  environment: "sandbox" | "production";
};

export type CustomerReceiptPage = {
  receipts: CustomerReceiptSummary[];
  next_cursor: string | null;
};
