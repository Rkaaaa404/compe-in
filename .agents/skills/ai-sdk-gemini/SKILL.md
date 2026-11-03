---
name: ai-sdk-gemini
description: Installed AI SDK and Gemini patterns for factual competition extraction and session-scoped assistance.
---

# AI SDK and Gemini

Follow [engineering discipline](../../rules/engineering-discipline.md).

- Reuse getLanguageModel. Keep GOOGLE_GENERATIVE_AI_API_KEY and GEMINI_API_KEY server-only; never expose keys via NEXT_PUBLIC variables or logs.
- Use installed AI SDK tool with Zod inputSchema, streamText and isStepCount(5) for bounded tool use; use generateText with Output.object for structured extraction.
- Reuse parseBoundedJson and SSRF-safe fetchSourceText at input/source boundaries. Preserve authentication and existing error responses; do not invent fallback subsystems.
- Tools must use the caller's session-scoped services. Never use admin queries to bypass catalog audiences or disclose unavailable competition names.
- Answer factually in Indonesian about competitions, official links, deadlines, eligibility, prizes, and team sizes. Missing facts stay unknown; do not invent amounts or convert foreign currencies. Extraction never chooses audiences or changes privacy.
