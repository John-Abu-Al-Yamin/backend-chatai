The MVP is the first working backend version of the Restaurant AI Menu Assistant. The goal is to deliver one reliable chat endpoint that can answer questions using the existing restaurant menu data and maintain a conversation across multiple messages.

### 4.1 Required for the MVP

The following items are required now and must be implemented:

#### A. Chat API

- Implement `POST /api/chat`.
- Accept a required `message` string.
- Accept an optional `conversationId` string or `null`.
- Return a consistent JSON response containing `success`, `conversationId`, `reply`, and `language` when successful.
- Use appropriate HTTP status codes and a consistent error response when a request fails.

#### B. Conversation Management

- Create a new conversation when `conversationId` is omitted or `null`.
- Load an existing conversation when a valid `conversationId` is supplied.
- Return a not-found error when the supplied conversation does not exist.
- Store each message with `role`, `content`, and `createdAt`.
- Store conversation-level `createdAt` and `updatedAt` timestamps.
- Use the MongoDB conversation document `_id` as the `conversationId`, unless the existing project already uses another established convention.
- Preserve the full conversation history in MongoDB.
- Send only a bounded amount of recent conversation history to the AI to control token usage.
- Allow the client to continue a conversation by sending back the same `conversationId`. No customer account or cross-device identity is required in this MVP.

#### C. Menu Data Integration

- Reuse the existing menu model and schema.
- Retrieve menu data from MongoDB and provide relevant menu information to the AI when generating an answer.
- Treat the database menu data as the source of truth.
- Do not hardcode menu items, prices, or ingredients inside the Chat Controller or AI Service.
- Use only fields that actually exist in the current menu schema and contain known values.
- If the menu schema does not contain information requested by the customer, the AI must say that the information is unavailable instead of guessing.

#### D. Gemini Integration

- Reuse the existing Gemini client, model configuration, and AI Service where available.
- Send the AI system instructions, menu context, and bounded conversation history to Gemini.
- Extract the assistant's text response and return it through the Chat API.
- Keep MongoDB queries and HTTP response handling outside the AI Service.
- Do not create a second Gemini client or duplicate configuration.

#### E. AI Response Rules

The AI must:

- Answer menu-related questions using only the supplied menu context.
- Never invent ingredients, prices, calories, preparation times, allergens, or dietary claims.
- Clearly state when requested information is unavailable and suggest asking a waiter.
- Handle allergy questions carefully. Never guarantee that a dish is safe unless the supplied data explicitly and reliably confirms it.
- Detect the customer's language and reply in the same language.
- Keep replies friendly, clear, and concise.
- Recommend dishes only when the available menu data supports the recommendation.
- Use recent conversation history to understand follow-up questions.
- Politely redirect questions unrelated to the restaurant or its menu.

#### F. Validation and Error Handling

- Reject a missing, non-string, empty, or whitespace-only `message`.
- Validate the format of `conversationId` before querying MongoDB.
- Handle a validly formatted but nonexistent `conversationId`.
- Handle MongoDB errors and Gemini errors, timeouts, or unusable responses.
- Return safe, consistent error messages to the client.
- Log useful diagnostic details on the server without exposing stack traces, API keys, provider internals, or sensitive configuration.
- Set a reasonable maximum message length and request body size.
- Do not save an assistant response if Gemini did not successfully generate one.
- Handle message persistence safely so a partial database write does not leave the conversation in an inconsistent state.

#### G. Testing

Verify the following using Postman or another API client:

- A first message without `conversationId` creates a conversation.
- The successful response contains a `conversationId`.
- A follow-up message using that ID loads the previous conversation.
- Follow-up questions such as "Is it spicy?" use the previous context.
- Arabic, English, and German messages receive replies in the same language.
- Existing menu information, such as a known price or ingredient, is answered accurately.
- Missing menu information, such as unavailable calories or allergens, is not guessed.
- Missing or empty messages are rejected.
- Malformed and nonexistent conversation IDs return appropriate errors.
- Simulated Gemini failures do not create fabricated assistant messages.
- API responses do not expose secrets or internal stack traces.

### 4.2 Not Required in the MVP

Do not implement the following now:

- Customer registration, login, or authentication.
- Multi-restaurant or multi-tenant support.
- Payments, food ordering, or table reservations.
- Frontend implementation.
- Redis or external session storage.
- RAG, embeddings, or vector databases (these were outside the original MVP scope; the current codebase has since added a RAG implementation, tracked in section 6).
- Advanced analytics or a restaurant admin dashboard.
- Persistent customer identity across devices.
- Conversation search, conversation listing, or a separate conversation retrieval API.
- Streaming responses or real-time socket communication.

### 4.3 MVP Completion Criteria

The MVP is considered complete when:

1. `POST /api/chat` works end to end.
2. A new conversation can be created and continued using its `conversationId`.
3. Conversation messages are persisted in MongoDB.
4. The AI receives menu context and recent conversation history.
5. Answers are grounded in the existing menu data and do not invent missing information.
6. The AI replies in the customer's language for the tested languages.
7. Validation and error handling cover the required failure cases.
8. The testing checklist in this section passes.

Implementation must reuse the existing backend structure, menu schema, Gemini configuration, and established project conventions. Do not add features outside this MVP scope.

## 5. Actual Implementation (Current Codebase)

The backend now implements the MVP chat flow and additional supporting features used by the frontend.

### Implemented Endpoints
- `POST /api/chat` — validates payload, creates/reuses conversation, builds menu + restaurant context, calls Gemini, persists messages, returns reply/metadata.
- `POST /api/chat/stream` — same chat flow with SSE streaming events (`delta`, `done`, `error`).
- `GET /api/chat/welcome` — returns localized suggested starter questions from `Accept-Language`.
- `GET /api/menu` — returns all menu items.
- `GET /api/restaurant-info` — returns the restaurant info document (working hours, recurring activities, events).
- `GET /api/reviews` / `POST /api/reviews` — list recent reviews and create review (rating 1-5, message).
- `GET /api/feedback` / `POST /api/feedback` — list feedback and create feedback/complaint.

### Actual Chat Behavior
- `message` is required (string, trimmed, non-empty, max `MAX_MESSAGE_LENGTH`, default 2000).
- `conversationId` may be omitted/`null` (new conversation) or a valid MongoDB ObjectId (existing conversation).
- Invalid `conversationId` format returns `400`; valid but missing conversation returns `404`.
- Conversation messages are stored with `role`, `content`, `createdAt`, and assistant `intent` (`none|reservation|contact_staff`).
- Conversation documents keep timestamps (`createdAt`, `updatedAt`) and history is preserved in MongoDB.
- Recent history sent to AI is bounded by `MAX_HISTORY_MESSAGES` (default 20).
- Gemini is called through `src/services/ai.service.js` using config from `src/config/ai.config.js`.
- Menu context comes from available MongoDB menu items (`Menu.find({ available: true })`).
- Restaurant context comes from `RestaurantInfo` and is formatted by `src/config/restaurant-info.js`.
- Response includes: `success`, `conversationId`, `reply`, `message`, `language`, `images`, `dishes`, `referencedDishes`, `imageRequested`, `suggestedQuestions`, `intent`, `actions`.
- Assistant replies are saved only after successful AI generation.

### Additional Implemented Behavior
- **Language detection** (`src/services/language.service.js`): Arabic, English, German, French, Russian, Greek heuristics; AI is instructed to answer in detected language.
- **Intent handling** (`src/services/intent.service.js` + `src/config/intents.js`): resolves `reservation` / `contact_staff` / `none`, including follow-up and restaurant-info disambiguation rules.
- **WhatsApp action** (`src/config/whatsapp.config.js`): actionable intents return a WhatsApp action payload/URL and localized handoff reply; repeated actionable action in same conversation is suppressed.
- **Suggested questions** (`src/config/suggested-questions.js` + AI fallback/localization): welcome suggestions and post-reply suggestions are localized; invalid AI suggestions fall back safely.
- **Image-aware chat** (`src/services/image.service.js`): detects explicit image requests, resolves referenced dishes from text/history/AI identification, returns image metadata and image context; non-image requests do not attach image galleries.
- **Safety/validation**: JSON body limit 10kb, centralized 404/error handlers, safe error messages, Gemini timeout/error mapping. Current `src/server.js` allows wildcard CORS and binds to `0.0.0.0`; it does not read `FRONTEND_URL`.

### Data/Utilities
- Mongoose models: `Menu`, `RestaurantInfo`, `Conversation`, `Review`, `Feedback`.
- Seeders: `menu.seeder.js` (clears + imports menu), `restaurantInfo.seeder.js` (upserts restaurant info), `migrate.menu.js` (normalizes menu fields).
- Tests present: `tests/intent-flow.test.js`, `tests/restaurant-info-context.test.js`, `tests/suggestion-language.test.js`, plus live scripts `tests/live-intent-scenarios.mjs` and `tests/live-restaurant-info.mjs`.

### Notes
- No authentication, ordering, payments, admin dashboard, or external session store is implemented. RAG status is documented in section 6.
- `src/middleware/` exists but currently has no middleware modules.

## 6. RAG Implementation and Roadmap (Current Checkout)

The current codebase has a RAG path in addition to the original MVP features. Implemented items:

- `KnowledgeChunk` persistence with source type/ID, chunk index, content hash, embedding metadata, content, and active state. A unique compound index covers `(sourceType, sourceId, chunkIndex)`.
- Gemini embeddings through `src/services/embedding.service.js`. Defaults are `gemini-embedding-001`, 768 dimensions, `RETRIEVAL_DOCUMENT` for documents, and `RETRIEVAL_QUERY` for questions.
- Idempotent ingestion of menu items and restaurant information, including changed-content updates and stale-chunk deletion.
- MongoDB Atlas Vector Search definition/checking and retrieval. Defaults: index `knowledge_chunks_vector_index`, vector field `embedding`, cosine similarity, and filter fields `sourceType` and `isActive`.
- RAG context integration in standard and streaming chat, with compact exact menu facts queried from MongoDB and fallback behavior when retrieval fails.
- Commands: `npm run rag:ingest` and `npm run rag:index:check`.

### Current RAG checklist

- [x] Implement embedding config/service and chunk schema.
- [x] Implement menu and restaurant-info ingestion and stale chunk cleanup.
- [x] Implement vector index definition/status checks and retrieval service.
- [x] Integrate retrieved context and verified exact menu facts into chat.
- [x] Add unit and mocked integration/scenario test coverage.
- [ ] Create the Atlas Vector Search index manually in the target database and confirm it is READY with `npm run rag:index:check`.
- [ ] Run `npm run rag:ingest` against the intended database with a valid Gemini API key.
- [ ] Fix the failing RAG scenario test file and rerun `npm test`.
- [ ] Validate ingestion and retrieval against live Gemini and Atlas; current automated integration tests use mocks.
- [ ] Add `restaurantId` to knowledge chunks, the Atlas filter index, and every vector query before enabling multi-restaurant data in a shared database.

Latest `npm test` run in this checkout: 10 test files passed and 1 failed. `tests/rag-phase8-scenarios.integration.test.js` has 7 failing subtests out of 15; failures include scenario expectation mismatches and a conversation test fixture without a `.save()` method. No live Atlas/Gemini validation has been run.

### Atlas index definition

The code's default expected index definition is:

```json
{
  "name": "knowledge_chunks_vector_index",
  "type": "vectorSearch",
  "definition": {
    "fields": [
      { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
      { "type": "filter", "path": "sourceType" },
      { "type": "filter", "path": "isActive" }
    ]
  }
}
```

Create this in MongoDB Atlas Search / Vector Search for the `KnowledgeChunk` collection. The checker validates the configured index name, vector dimensions, similarity, and readiness but does not create or update Atlas indexes. `restaurantId` is not currently part of this index or query filter, so retrieval does not provide multi-tenant isolation.

The schema accepts `faq` and `document` source types, but ingestion currently creates only `menu_item` and `restaurant_info` chunks. The server currently uses wildcard CORS and binds to `0.0.0.0`; `FRONTEND_URL` is not read in `src/server.js`.

