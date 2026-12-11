ALTER TABLE "commandes" ADD COLUMN "tracking_token" TEXT;

CREATE UNIQUE INDEX "commandes_tracking_token_key" ON "commandes"("tracking_token");
