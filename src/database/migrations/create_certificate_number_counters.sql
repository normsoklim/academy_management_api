-- Create certificate number counters table (yearly sequence reset)
CREATE TABLE "certificate_number_counters" (
    "year" INTEGER PRIMARY KEY,
    "last_number" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "CHK_certificate_counter_positive" CHECK ("last_number" >= 0)
);
