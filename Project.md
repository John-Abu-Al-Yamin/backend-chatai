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
- RAG, embeddings, or vector databases.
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
