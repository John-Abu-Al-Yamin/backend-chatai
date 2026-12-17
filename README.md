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
- CORS configured with `FRONTEND_URL` origin (default `http://localhost:5173`).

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
    │   └── language.service.js      # language detection + labels
    ├── models/
    │   ├── Menu.js                  # Menu schema/model
    │   ├── RestaurantInfo.js        # Working hours, recurring activities, events schema/model
    │   ├── conversation.model.js    # Conversation/messages schema/model
    │   ├── Review.js                # Review schema/model
    │   └── Feedback.js              # Feedback/complaint schema/model
    ├── seeders/
    │   ├── menu.seeder.js           # Imports menu data (clears existing menu first)
    │   ├── restaurantInfo.seeder.js # Upserts restaurant info seed
    │   └── migrate.menu.js          # Backfills/normalizes menu fields
    ├── data/
    │   └── data.js                  # Menu seed data
    └── middleware/                  # (present; no middleware files currently)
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
```

Notes:
- `MONGODB_URI` and `GEMINI_API_KEY` are required for full chat functionality.
- The code provides defaults for some values (e.g. port, model, frontend URL, WhatsApp phone, time zone).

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

## Tests

Current test files under `backend/tests/`:
- `intent-flow.test.js`
- `restaurant-info-context.test.js`
- `suggestion-language.test.js`
- `live-intent-scenarios.mjs` (live script)
- `live-restaurant-info.mjs` (live script)

## Implementation Notes

- The backend includes both a standard JSON chat endpoint and an SSE streaming chat endpoint; the current frontend uses the standard endpoint.
- The chat service persists assistant replies only after a successful AI response is generated.
- Restaurant info context is injected into AI prompts so hours/events questions can be answered from stored restaurant data (not menu data).
- The `src/middleware` directory exists but currently contains no middleware modules.
