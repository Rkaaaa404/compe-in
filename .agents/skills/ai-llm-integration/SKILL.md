---
name: ai-llm-integration
description: "Design and integration standards for Large Language Models (LLMs) such as Google Gemini, OpenAI, and AWS Bedrock. Covers tool use (function calling), Indonesian prompt engineering, rate limit handling, token security, and graceful degradation."
---

# AI & LLM Integration Guidelines

Best practices for building intelligent LLM-powered applications.

---

## 1. Function Calling & Tool Use Architecture

When connecting LLMs to databases or external backend services:
1. **Precision in Tool Declarations**: Every `FunctionDeclaration` must include clear descriptions of *when* to invoke the tool, detailed parameter types (`SchemaType.STRING`, `SchemaType.OBJECT`, etc.), and required field specifications.
2. **Multi-Turn Loop Handling**: Implement an iterative execution loop to handle chained function calls (LLM requests tool call $\rightarrow$ server executes tool $\rightarrow$ sends tool response back to LLM $\rightarrow$ LLM requests next tool or generates final prose). Set an explicit cap (e.g., maximum 5 iterations) to prevent infinite recursion.
3. **Parameter Validation**: Always validate LLM-provided arguments before passing them into SQL query builders or sensitive backend functions to prevent query failures or injection attacks.

---

## 2. Prompt Engineering & Assistant Persona

1. **Language & Tone**:
   - Establish the primary communication language in the system instructions (e.g., Bahasa Indonesia for Indonesian university students).
   - Maintain an informative, respectful, encouraging, and actionable persona.
2. **Domain Guardrails**:
   - Define strict domain boundaries (e.g., "Answer questions regarding scholarships, university admissions, and educational opportunities. Politely deflect unrelated queries").
   - Require actionable outputs: always cite official application links, deadlines, and eligibility prerequisites when suggesting scholarships.

---

## 3. Token Security & Graceful Degradation

1. **Server-Side API Key Isolation**:
   - LLM access tokens (`GOOGLE_AI_API_KEY`, AWS credentials) must strictly reside in server-side environment variables (`process.env.*`).
   - Never expose credentials to browser bundles (`NEXT_PUBLIC_*`).
2. **User-Friendly Error Handling**:
   - Catch authentication errors (invalid API keys, missing environment variables, quota limits, HTTP 429) and return clear, actionable instructions rather than unformatted stack traces.
   - Provide deterministic search/filtering fallbacks if the AI model becomes unavailable.
