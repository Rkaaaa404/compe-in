-- =============================================================================
-- Compe-In — Forward Migration 028: remember each import card's Telegram message
-- so "Simpan semua" can update every card, not only the one that was tapped.
-- =============================================================================

alter table public.telegram_import_drafts add column if not exists message_id bigint;
