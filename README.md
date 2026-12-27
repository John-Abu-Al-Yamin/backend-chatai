# Athena Greek Taverna — Backend

Node.js/Express backend for the Athena Greek Taverna AI menu assistant. It exposes REST APIs for menu data, restaurant information, chat with Gemini, reviews, and feedback, and stores data in MongoDB.

## Technology Stack

- **Node.js** (ES modules)
- **Express 5**
- **MongoDB + Mongoose 9**
- **Google GenAI SDK (`@google/genai`)** for Gemini responses
- **dotenv** for environment configuration
- **cors**, **morgan**
- **nodemon** (development)

## Implemented Features

### 1. Chat API (AI assistant)
- `POST /api/chat`: validates input, loads/creates conversation, retrieves menu + restaurant context, calls Gemini, stores conversation messages, returns structured JSON response.
- `POST /api/chat/stream`: same chat processing flow but streams assistant reply text via Server-Sent Events (`delta`/`done`/`error` events).
- `GET /api/chat/welcome`: returns localized initial suggested questions based on `Accept-Language`.

Chat behavior implemented in services:
- Creates a new conversation when `conversationId` is missing/null/empty.
- Reuses existing conversation when a valid MongoDB ObjectId is provided.
- Returns `404` for valid-but-missing conversation IDs and `400` for invalid IDs.
- Stores `user` and `assistant` messages (including assistant `intent`) in MongoDB.
- Sends only a bounded recent history to Gemini (`MAX_HISTORY_MESSAGES`, default 20).
- Uses menu data (available items only) and restaurant info as grounded context.
- Detects user language (supports Arabic, English, German, French, Russian, Greek heuristics) and instructs Gemini to reply in the same language.
- Returns safe fallback suggested questions when AI suggestions are missing/invalid/wrong-language.
- Detects actionable intents (`reservation`, `contact_staff`) and returns WhatsApp action metadata when appropriate (and avoids repeating the same actionable intent action in the same conversation).
- Supports image-aware responses:
  - Detects explicit image requests.
  - Finds referenced dishes from message/history/AI dish identification.
  - Returns image metadata (`images`, `referencedDishes`, `imageRequested`) and image-context instructions for Gemini.

### 2. Menu API
- `GET /api/menu`: returns all menu items from MongoDB (`success`, `count`, `data`).

### 3. Restaurant Info API
- `GET /api/restaurant-info`: returns the single restaurant info document (working hours, recurring activities, special events).
- Returns `404` if no restaurant info document exists.

### 4. Reviews API
- `GET /api/reviews`: returns latest 20 reviews (`rating`, `message`, `createdAt`), newest first.
- `POST /api/reviews`: validates and creates a review (`rating` integer 1-5, message required, max 600 chars).

### 5. Feedback API
- `GET /api/feedback`: returns feedback entries (`name`, `contact`, `message`, `type`, `createdAt`), newest first.
- `POST /api/feedback`: validates and creates feedback/complaint.
  - `type` accepted as `complaint` or defaults to `feedback`
  - `name` optional (max 80)
  - `contact` optional (max 120)
  - `message` required (max 1200)

### 6. Validation, Errors, and Safety
- Central JSON 404 handler for unknown routes.
- Central error handler returns consistent JSON:
  - operational errors (`statusCode`/`status`) return their message
  - non-operational/unexpected errors return `500` with generic "Internal Server Error"
- Chat payload validation:
  - `message` must be a non-empty string (trimmed)
  - max message length (`MAX_MESSAGE_LENGTH`, default 2000)
  - `conversationId` must be string/null/undefined (and valid ObjectId when used)
- Gemini errors are mapped to safe 502/504 responses; server logs diagnostic info without exposing secrets/stack traces to clients.
- `express.json` body limit set to `10kb`.
- The current server sets CORS origin to `*` and listens on `0.0.0.0`; `FRONTEND_URL` is not currently used by `src/server.js`.

### 7. Retrieval-Augmented Generation (RAG)
- Chat retrieves relevant knowledge from MongoDB Atlas Vector Search for semantic menu and restaurant questions.
- Knowledge ingestion currently covers menu items and restaurant information. Menu items are stored as one deterministic chunk each; restaurant hours, activities, and events are stored as separate chunks.
- Gemini embeddings default to `gemini-embedding-001`, 768 dimensions, `RETRIEVAL_DOCUMENT` for ingested content, and `RETRIEVAL_QUERY` for questions.
- Atlas Vector Search defaults to index `knowledge_chunks_vector_index`, vector path `embedding`, cosine similarity, and filter fields `sourceType` and `isActive`.
- Chat combines retrieved semantic context with compact exact menu facts queried from MongoDB. Exact prices, currency, availability, and IDs come from structured menu records. If retrieval is unavailable, chat continues without retrieved chunks and attempts to use verified menu facts.
- **Multi-tenant limitation:** `restaurantId` is not stored on knowledge chunks, indexed for Vector Search filtering, or applied to the `$vectorSearch` filter. Add it throughout ingestion, the Atlas index, and query construction before using multiple restaurants in a shared database.

#### RAG roadmap and current status
- **Implemented in code:** embedding configuration/service; `KnowledgeChunk` schema; idempotent menu and restaurant-info ingestion with stale-chunk cleanup; Atlas index definition and readiness check; vector retrieval; standard and streaming chat integration; exact-menu fact lookup and fallback behavior.
- **Implemented commands:** `npm run rag:ingest` and `npm run rag:index:check`.
- **Pending:** create and verify the Atlas index in the target cluster, run ingestion against the intended database, resolve the failing RAG scenario test file, and validate against live Gemini and Atlas services. Multi-tenant isolation remains a prerequisite for multi-restaurant use.

#### RAG-related files in the current working tree
- **New:** `src/config/rag.config.js` holds embedding, index, and retrieval defaults; `src/models/KnowledgeChunk.js` defines persisted chunks; `src/services/embedding.service.js`, `ingestion.service.js`, `rag.service.js`, and `vector-index.service.js` implement embedding, synchronization, retrieval, and index checks; `src/seeders/knowledge.ingest.js` and `rag.index-check.js` are the CLI entry points.
- **Modified:** `package.json` adds the two RAG commands; `src/services/chat.service.js` selects RAG/exact facts and passes bounded context; `src/services/ai.service.js` and `src/config/ai-instructions.js` pass and explain retrieved/verified context; `src/controllers/chat.controller.js` exports payload validation for tests; `src/server.js` currently changes CORS to wildcard and binds to `0.0.0.0`.
- **New tests/helpers:** `tests/ingestion.unit.test.js`, `rag-phase2.unit.test.js`, `rag-index.unit.test.js`, `rag-retrieval.unit.test.js`, `rag-chat-phase6.unit.test.js`, `rag-phase8.unit.test.js`, `rag-phase8.integration.test.js`, and `rag-phase8-scenarios.integration.test.js`; `tests/helpers/rag-harness.js` and `rag-phase8-fixtures.js` supply in-memory models and fixtures.

## Project Structure

```text
backend/
├── package.json
├── Project.md
├── README.md
└── src/
    ├── server.js                    # Express app bootstrap, middleware, routes, error handlers
    ├── config/
    │   ├── db.js                    # MongoDB connection
    │   ├── ai.config.js             # Gemini client/model config
    │   ├── ai-instructions.js       # System instructions for Theo assistant
    │   ├── intents.js               # Intent constants/normalization
    │   ├── suggested-questions.js   # Localized welcome/fallback suggestions
    │   ├── restaurant-info.js       # Restaurant context formatting helpers
    │   ├── rag.config.js            # Embedding, Atlas index, and retrieval settings
    │   └── whatsapp.config.js       # WhatsApp action/reply config + URL builder
    ├── controllers/
    │   ├── chat.controller.js       # /chat handlers + payload validation + SSE writer
    │   ├── menu.controller.js       # /menu handler
    │   ├── restaurantInfo.controller.js # /restaurant-info handler
    │   └── feedback.controller.js   # reviews/feedback handlers + validation
    ├── routes/
    │   └── index.js                 # API route registration
    ├── services/
    │   ├── chat.service.js          # chat orchestration (context, AI, persistence, response)
    │   ├── ai.service.js            # Gemini request/stream/parsing/dish identification
    │   ├── image.service.js         # image request detection and dish image resolution
    │   ├── intent.service.js        # intent resolution and WhatsApp action selection
    │   ├── language.service.js      # language detection + labels
    │   ├── embedding.service.js     # Gemini embeddings, validation, and retries
    │   ├── ingestion.service.js     # Build/synchronize menu and restaurant chunks
    │   ├── rag.service.js           # Atlas vector retrieval and context formatting
    │   └── vector-index.service.js  # Atlas index definition and readiness checks
    ├── models/
    │   ├── Menu.js                  # Menu schema/model
    │   ├── RestaurantInfo.js        # Working hours, recurring activities, events schema/model
    │   ├── conversation.model.js    # Conversation/messages schema/model
    │   ├── Review.js                # Review schema/model
    │   ├── Feedback.js              # Feedback/complaint schema/model
    │   └── KnowledgeChunk.js        # Knowledge chunks and Gemini embeddings
    ├── seeders/
    │   ├── menu.seeder.js           # Imports menu data (clears existing menu first)
    │   ├── restaurantInfo.seeder.js # Upserts restaurant info seed
    │   ├── migrate.menu.js          # Backfills/normalizes menu fields
    │   ├── knowledge.ingest.js      # RAG ingestion CLI entry point
    │   └── rag.index-check.js       # Atlas Vector Search index check CLI
    ├── data/
    │   └── data.js                  # Menu seed data
    ├── middleware/                  # (present; no middleware files currently)
└── tests/                           # Unit and mocked integration tests, including RAG
```

## API Endpoints

Base URL (local default): `http://localhost:5000/api`

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/menu` | Get all menu items |
| `GET` | `/restaurant-info` | Get restaurant info (hours/activities/events) |
| `POST` | `/chat` | Send chat message and receive AI response |
| `POST` | `/chat/stream` | Send chat message and receive SSE stream + final result |
| `GET` | `/chat/welcome` | Get localized initial suggested questions |
| `GET` | `/reviews` | Get latest reviews (max 20) |
| `POST` | `/reviews` | Create a review |
| `GET` | `/feedback` | Get feedback entries |
| `POST` | `/feedback` | Create feedback/complaint |

### Chat Endpoint Details

#### `POST /api/chat`

Request body:
```json
{
  "message": "What ingredients are in Chicken À La Cream?",
  "conversationId": null
}
```

Success response (shape):
```json
{
  "success": true,
  "conversationId": "66f0c2...",
  "reply": "Chicken À La Cream contains ...",
  "message": "Chicken À La Cream contains ...",
  "language": "en",
  "images": [],
  "dishes": [],
  "referencedDishes": [],
  "imageRequested": false,
  "suggestedQuestions": [
    { "text": "What ingredients are in this dish?", "category": "ingredients" }
  ],
  "intent": "none",
  "actions": []
}
```

Validation/error examples:
- `400` for missing/empty/non-string `message`, too-long message, invalid `conversationId` type/format
- `404` for valid but nonexistent `conversationId`
- `502`/`504` for Gemini service failures/timeouts (safe messages)

#### `POST /api/chat/stream` (SSE)

- Request body is the same as `POST /api/chat`.
- Response content type: `text/event-stream`.
- Events emitted:
  - `delta`: `{ "delta": "...", "reply": "..." }` (partial reply text as it is generated)
  - `done`: full chat response payload (same shape as `/api/chat` success)
  - `error`: `{ "success": false, "message": "...", "statusCode": ... }`

#### `GET /api/chat/welcome`

- Reads `Accept-Language` request header.
- Returns localized suggested questions (supports configured languages; falls back to English).

Example response:
```json
{
  "success": true,
  "suggestedQuestions": [
    { "text": "Explore the Menu", "category": "menu" },
    { "text": "Vegetarian Options", "category": "dietary" }
  ]
}
```

## Data Models (Summary)

### `Menu`
Stores menu items used by both the menu API and AI grounding. Key fields include:
- `name`, `category`, `course`, `description`, `price`, `currency`, `size`
- `ingredients[]`
- `preparation` (`method`, `sauce`, `cookingStyle`)
- `dietary` flags (`vegetarian`, `vegan`, `glutenFree`, `dairyFree`, `lowCarb`)
- `characteristics` (`flavor[]`, `texture[]`, `portionSize`, `heaviness`)
- `allergens` (`contains[]`, `mayContain[]`, `verified`)
- `imageUrl`, `images[]`, `available`
- timestamps (`createdAt`, `updatedAt`)

### `RestaurantInfo`
Single restaurant document (by `restaurantId`) containing:
- `workingHours[]` (`day`, `open`, `close`, `isClosed`)
- `recurringActivities[]` (name/day/time/details/isActive)
- `events[]` (name/date/time/details/isActive)
- timestamps

### `Conversation`
- `messages[]`: `{ role: "user"|"assistant", content, intent, createdAt }`
- timestamps (`createdAt`, `updatedAt`)
- index on `updatedAt`

### `Review`
- `rating` (1-5), `message`, timestamps

### `Feedback`
- `name`, `contact`, `message`, `type` (`feedback`|`complaint`), timestamps

## Environment Variables

Create a `.env` file in `backend/`:

```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/athena
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
GEMINI_TIMEOUT_MS=30000
FRONTEND_URL=http://localhost:5173
MAX_MESSAGE_LENGTH=2000
MAX_HISTORY_MESSAGES=20
RESTAURANT_TIME_ZONE=Africa/Cairo
WHATSAPP_PHONE=201286976691
WHATSAPP_DISPLAY_PHONE=01286976691
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_EMBEDDING_DIMENSIONS=768
GEMINI_EMBEDDING_DOCUMENT_TASK=RETRIEVAL_DOCUMENT
GEMINI_EMBEDDING_QUERY_TASK=RETRIEVAL_QUERY
GEMINI_EMBEDDING_TIMEOUT_MS=15000
GEMINI_EMBEDDING_MAX_RETRIES=2
MONGODB_VECTOR_INDEX=knowledge_chunks_vector_index
RAG_NUM_CANDIDATES=80
RAG_TOP_K=5
RAG_MIN_SCORE=0.55
RAG_MAX_CONTEXT_CHUNKS=5
RAG_MAX_CHUNK_CHARS=1200
RAG_CHUNK_OVERLAP_CHARS=120
RAG_MAX_VERIFIED_ITEMS=8
```

Notes:
- `MONGODB_URI` and `GEMINI_API_KEY` are required for full chat functionality.
- The code provides defaults for some values (e.g. port, model, frontend URL, WhatsApp phone, time zone).
- Embedding dimensions are clamped to 128–3072; the Atlas vector index must use the effective configured dimension.
- `src/server.js` currently sets CORS origin to `*` and listens on `0.0.0.0`; `FRONTEND_URL` is not used by that file.

## Setup & Run

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `backend/.env` with the required variables.
3. Start MongoDB.
4. (Optional but recommended) seed data:
   ```bash
   npm run seed:restaurant
   npm run seed:menu
   ```
5. Start the API:
   ```bash
   npm run dev
   ```
   or
   ```bash
   npm start
   ```
6. Create the Atlas Vector Search index described below, then run:
   ```bash
   npm run rag:index:check
   npm run rag:ingest
   ```
   The check reports index state and does not create an index. Ingestion calls Gemini and writes chunks to the database selected by `MONGODB_URI`.

Server default URL: `http://localhost:5000`

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start server with nodemon |
| `npm start` | Start server with Node |
| `npm run seed:menu` | Clear and insert menu seed data from `src/data/data.js` |
| `npm run seed:restaurant` | Upsert restaurant info seed |
| `npm run migrate:menu` | Normalize/backfill menu fields for existing records |
| `npm test` | Run Node test runner on `tests/*.test.js` |
| `npm run test:live:intents` | Run live intent scenario script |
| `npm run test:live:restaurant-info` | Run live restaurant-info scenario script |
| `npm run rag:ingest` | Ingest/synchronize menu and restaurant knowledge chunks and embeddings |
| `npm run rag:index:check` | Check Atlas index presence, readiness, dimensions, and similarity |

## Tests

Current test files under `backend/tests/`:
- `intent-flow.test.js`
- `restaurant-info-context.test.js`
- `suggestion-language.test.js`
- `live-intent-scenarios.mjs` (live script)
- `live-restaurant-info.mjs` (live script)
- `ingestion.unit.test.js`, `rag-phase2.unit.test.js`, `rag-index.unit.test.js`, `rag-retrieval.unit.test.js`, `rag-chat-phase6.unit.test.js`, `rag-phase8.unit.test.js`
- `rag-phase8.integration.test.js` and `rag-phase8-scenarios.integration.test.js` (mocked; do not contact live Gemini or Atlas)
- `helpers/rag-harness.js` and `helpers/rag-phase8-fixtures.js` (test-only in-memory models and fixtures)

Latest run in this checkout: `npm test` reports **10 test files passed and 1 failed**. The failing file is `tests/rag-phase8-scenarios.integration.test.js`, with 7 of 15 subtests failing. Failures include mismatched language/exact-fact expectations and a conversation fixture missing `.save()`. Run `node tests/rag-phase8-scenarios.integration.test.js` for individual failure output. No live Atlas/Gemini test was run.

### MongoDB Atlas manual setup

Create a **Vector Search** index on the Mongoose `KnowledgeChunk` collection (normally `knowledgechunks`) with this default definition. If environment overrides are set, use the effective values printed by `npm run rag:index:check`.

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

Wait until the index is `READY`/queryable, then run `npm run rag:index:check`. Ingestion currently handles menu items and restaurant information. Although the schema permits `faq` and `document` source types, no ingestion source for them is wired up. Before multi-tenant use, add `restaurantId` to each chunk, the Atlas filter definition, and every vector query filter.

## Implementation Notes

- The backend includes both a standard JSON chat endpoint and an SSE streaming chat endpoint; the current frontend uses the standard endpoint.
- The chat service persists assistant replies only after a successful AI response is generated.
- Restaurant info context is injected into AI prompts so hours/events questions can be answered from stored restaurant data (not menu data).
- RAG embedding, ingestion, retrieval, and chat integration are implemented. Manual Atlas index provisioning, live-service validation, and fixing the failing RAG scenario test file remain outstanding.
- `KnowledgeChunk` stores source identity/type, chunk index, title/content/hash, embedding/model/dimensions, metadata, and active state; a unique compound index covers source type, source ID, and chunk index.
- The `src/middleware` directory exists but currently contains no middleware modules.
