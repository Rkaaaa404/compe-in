// Dependency-free chat constants, safe to import from the always-mounted ChatWidget.

/** sessionStorage key for a competition draft handed from the chat to /competitions/new. */
export const CHAT_DRAFT_STORAGE_KEY = 'compein:chat-draft';

/** Response header carrying the per-response action-card nonce. */
export const ACTION_NONCE_HEADER = 'x-compein-action-nonce';

/** Max base64 length of a chat image attachment (~1.5 MB of image bytes). */
export const CHAT_ATTACHMENT_MAX_CHARS = 2_100_000;
