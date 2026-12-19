# AI Appointment Scheduler

A multi-tenant appointment booking backend and dashboard. A caller phones a business, answers a guided set of questions by voice, and the appointment is written to that business's Google Calendar with an SMS confirmation.

## Features

- **Voice booking flow** - A fixed sequence (name, purpose, time slot, confirmation), with Claude interpreting the caller's answers
- **Voice Integration** - Twilio-powered phone calls with speech-to-text and text-to-speech
- **Google Calendar Sync** - Automatic calendar availability checking and event creation
- **Multi-Tenant Architecture** - Each business gets their own phone number, calendar, and settings
- **Dashboard** - Next.js admin panel for managing appointments, phone numbers, and business settings
- **Phone Number Provisioning** - Search and provision local phone numbers through Twilio
- **SMS Confirmations** - Automatic appointment confirmation texts to callers

## How It Works

1. Customer calls the business phone number
2. AI assistant answers and guides the conversation
3. Customer provides their name and appointment purpose
4. AI checks calendar availability and offers time slots
5. Customer selects a slot and confirms
6. Appointment is created in Google Calendar
7. SMS confirmation is sent to the customer

## Status and limitations

A working prototype, not a hardened production service:

- Call state is held in memory, so a restart drops active calls.
- Twilio webhook signature validation is not enabled yet.
- Set your own `JWT_SECRET`; the built-in fallback is for local development only.
- Google OAuth tokens are stored in the database without encryption.
- There are no automated tests.

## Tech Stack

**Backend**
- Node.js + Express
- TypeScript
- PostgreSQL with Drizzle ORM
- Twilio Voice & SMS
- Google Calendar API
- Claude AI (Anthropic)

**Frontend**
- Next.js 16
- React 19
- Tailwind CSS

## Prerequisites

- Node.js 18+
- PostgreSQL database
- Twilio account with voice capabilities
- Google Cloud project with Calendar API enabled
- Anthropic API key

## Installation

```bash
# Clone the repository
git clone https://github.com/bilalhussainx/ai-caller.git
cd ai-caller

# Install backend dependencies
npm install

# Install dashboard dependencies
cd dashboard && npm install && cd ..

# Set up environment variables
cp .env.example .env
# Edit .env with your credentials

# Set up the database
npm run db:push

# Authenticate with Google Calendar
npm run auth:google
```

## Configuration

Create a `.env` file based on `.env.example`:

```env
# Server
PORT=3000
BASE_URL=https://your-domain.com

# Database
DATABASE_URL=postgresql://user:password@localhost:5432/ai_caller

# Google Calendar API
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/calendar/auth/callback

# Twilio
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1234567890

# Anthropic
ANTHROPIC_API_KEY=your_anthropic_key

# Business Settings
BUSINESS_NAME=Your Business Name
TIMEZONE=America/New_York
BUSINESS_HOURS_START=09:00
BUSINESS_HOURS_END=17:00
APPOINTMENT_DURATION_MINUTES=30
```

## Running the Application

```bash
# Development mode (backend)
npm run dev

# Development mode (dashboard)
cd dashboard && npm run dev

# Production build
npm run build
npm start
```

## API Endpoints

### Authentication
- `POST /auth/register` - Register new business
- `POST /auth/login` - Login
- `GET /auth/me` - Get current user

### Dashboard
- `GET /api/dashboard/business` - Get business settings
- `PUT /api/dashboard/business` - Update business settings
- `GET /api/dashboard/appointments` - List appointments
- `GET /api/dashboard/phone/search` - Search available phone numbers
- `POST /api/dashboard/phone/provision` - Provision a phone number
- `GET /api/dashboard/calendar/status` - Check calendar connection

### Voice Webhooks (Twilio)
- `POST /voice/incoming` - Handle incoming calls
- `POST /voice/continue` - Continue conversation

## Database Schema

The application uses the following main tables:
- `users` - Authentication and user accounts
- `businesses` - Business profiles and settings
- `phone_numbers` - Provisioned Twilio numbers
- `google_oauth_tokens` - Calendar OAuth credentials
- `appointments` - Booked appointments
- `call_sessions` - Active call state
- `subscriptions` - Billing information

## Project Structure

```
ai-caller/
├── src/
│   ├── config/         # Environment configuration
│   ├── db/             # Database schema and connection
│   ├── middleware/     # Auth and tenant resolution
│   ├── routes/         # API route handlers
│   ├── services/       # Business logic
│   │   ├── ai-agent.ts    # Claude conversation handler
│   │   ├── calendar.ts    # Google Calendar integration
│   │   └── twilio.ts      # TwiML generation
│   ├── types/          # TypeScript types
│   └── index.ts        # Express app entry point
├── dashboard/          # Next.js admin frontend
├── scripts/            # Utility scripts
└── drizzle.config.ts   # Database migrations config
```

## Deployment

### Twilio Webhook Setup

Configure your Twilio phone number webhook to point to:
```
https://your-domain.com/voice/incoming
```

### Environment Requirements

- HTTPS is required for Twilio webhooks
- The server needs to be publicly accessible
- Use a service like ngrok for local development

## License

ISC (as declared in `package.json`).

## Author

Bilal Hussain, full-stack and AI engineer, Toronto. [bilalhussain.dev](https://bilalhussain.dev) | [Upwork](https://www.upwork.com/freelancers/~014bd51899f5fff4db)

