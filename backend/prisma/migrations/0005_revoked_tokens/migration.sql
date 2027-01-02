CREATE TABLE "revoked_tokens" (
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(0) NOT NULL,
    "revoked_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revoked_tokens_pkey" PRIMARY KEY ("token_hash")
);

CREATE INDEX "revoked_tokens_expires_at_idx" ON "revoked_tokens"("expires_at");
