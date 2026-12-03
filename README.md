# AgroMate

A MERN marketplace and farm assistant with three roles.

| Role | What they can do |
|---|---|
| Farmer | Register and log in, get crop recommendations from soil and weather data, detect plant diseases from a photo (Google Gemini), list products for sale, see orders |
| Customer | Register and log in, browse and search products, add to cart, place orders |
| Admin | See platform stats, view farmers and customers, deactivate/activate or delete accounts |

Flow: Home → Login → farmer / customer / admin page (decided by the account's role).

## Requirements
- Node.js 18 or newer
- MongoDB running locally (`mongodb://127.0.0.1:27017`) or a free MongoDB Atlas connection string
- A Gemini API key from https://aistudio.google.com/apikey (only needed for disease detection)

## Setup
```bash
# 1. install everything
npm run install:all

# 2. configure the backend
cd backend
cp .env.example .env          # Windows: copy .env.example .env
# edit .env: set JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, GEMINI_API_KEY, MONGO_URI
# for email password resets, also set RESEND_API_KEY and RESEND_FROM_EMAIL
cd ..
```

## Run in development (two terminals)
```bash
# terminal 1: API on http://localhost:5009
cd backend && npm run dev

# terminal 2: React app on http://localhost:5173 (proxies /api to the backend)
cd frontend && npm run dev
```
Open http://localhost:5173.

## Run as one server (production style)
```bash
npm run build     # builds the React app into frontend/dist
npm start         # Express serves the API and the built app on http://localhost:5009
```

## Accounts
- **Admin**: created automatically on first start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`. Sign in via "Admin sign in" on the home page. Change the password before deploying.
- **Farmers and customers** register themselves on the Create account page.
- A customer only sees products after a farmer lists them, so register a farmer first and add a product.

## Test
With the backend running against a MongoDB instance:
```bash
npm test
```
`backend/smoke-test.js` runs 30 end-to-end checks: registration and login, role protection, crop recommendation, product CRUD, search, cart, stock limits, checkout, and admin deactivate/delete.

## Notes
- Crop recommendations use a scoring model over ideal ranges for 22 crops (N, P, K, temperature, humidity, pH, rainfall). The ranges are in `backend/crops.js`.
- Disease detection sends the photo to Gemini (`GEMINI_MODEL`, default `gemini-2.5-flash`) from the server, so the key never reaches the browser. If Google retires that model name, set `GEMINI_MODEL` to a current one.
- Passwords are hashed with bcrypt; sessions use 7-day JWTs.
- Forgot password emails a 6-digit reset code that expires after 10 minutes and locks after 5 incorrect attempts. To enable delivery, configure a [Resend API key](https://resend.com/docs/api-reference/emails/send-email) and a sender address verified in Resend as `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.

## Structure
```
backend/   server.js (routes) · models.js (Mongoose) · crops.js · smoke-test.js
frontend/  src/App.jsx · src/pages/{Public,Farmer,Customer,Admin}.jsx · src/styles.css
```
