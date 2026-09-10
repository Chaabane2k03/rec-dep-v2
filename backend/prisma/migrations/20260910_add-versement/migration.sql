-- Migration: add VERSEMENT value to ExpenseCategory enum
-- Generated: 2026-09-10

DO $$
BEGIN
  -- Add VERSEMENT enum label if it doesn't already exist
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_enum e ON t.oid = e.enumtypid
    WHERE lower(t.typname) = 'expensecategory' AND e.enumlabel = 'VERSEMENT'
  ) THEN
    ALTER TYPE "ExpenseCategory" ADD VALUE 'VERSEMENT';
  END IF;
END
$$;
