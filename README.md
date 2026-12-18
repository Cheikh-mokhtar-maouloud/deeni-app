# Deeni — the debt notebook you fill with your voice

**Deeni** (Arabic for "my debts") is an app for small neighborhood shops in Mauritania. The shopkeeper records a customer's debt by speaking in Hassaniya, confirms it, and keeps track of every customer's account.

- `server/` — the API: Node.js + Express + MongoDB
- `mobile/` — the app: React Native (Expo)
- `server/public/portal.html` — **Dinak** ("your debts"), the customer's web page, opened from a link with no app to install

The app is called **Deeni** for the shop owner, and **Dinak** for the customer who wants to check what they owe.

> The app's interface is in Arabic (right-to-left), as it is built for Mauritanian shopkeepers.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard.png" width="230" alt="Dashboard"><br><b>Dashboard</b><br>Total owed, entries without a price, due dates, latest entries</td>
    <td align="center"><img src="docs/screenshots/customers.png" width="230" alt="Customers"><br><b>Customers</b><br>Search and filter: due soon, late, over the credit limit</td>
    <td align="center"><img src="docs/screenshots/customer-account.png" width="230" alt="Customer account"><br><b>Customer account</b><br>Balance, debt / payment, WhatsApp reminder, history</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/voice-record.png" width="230" alt="Voice recording"><br><b>Voice recording</b><br>Say "Mohamed took bread and cheese for 250"</td>
    <td align="center"><img src="docs/screenshots/manual-entry.png" width="230" alt="Manual entry"><br><b>Manual entry</b><br>Works without AI and without internet</td>
    <td align="center"><img src="docs/screenshots/no-price.png" width="230" alt="No price"><br><b>No price</b><br>Entries kept out of balances until the amount is given</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/statement.png" width="230" alt="Monthly statement"><br><b>Monthly statement</b><br>Carried-over balance, sent on WhatsApp</td>
    <td align="center"><img src="docs/screenshots/customer-portal.png" width="230" alt="Dinak customer page"><br><b>Dinak (customer web page)</b><br>The customer sees their debt and can report a mistake</td>
    <td align="center"><img src="docs/screenshots/login.png" width="230" alt="Login"><br><b>Login</b><br>Phone number + one-time code</td>
  </tr>
</table>

## Running it on your computer

### 1. Database
```bash
docker compose up -d        # MongoDB as a replica set (required for transactions)
```
Or use MongoDB Atlas and put its connection string in `MONGO_URI`.

### 2. Server
```bash
cd server
cp .env.example .env        # put your keys in it
npm install
npm test                    # 21 tests
npm start                   # http://localhost:4000
```
In development the login code is shown in the app itself, so you don't need SMS to try it.

### 3. Mobile app
```bash
cd mobile
npm install
# put your computer's address in app.json → extra.apiUrl (e.g. http://192.168.1.10:4000)
npx expo run:android        # requires Android Studio
```
Note: the app uses native modules (Face ID / fingerprint, microphone, camera), so run it with `expo run:android` or build it with EAS (`npx eas build -p android --profile preview`), not with Expo Go.

## Keys you need (in `server/.env`)
| Key | What for | Without it |
|---|---|---|
| `ANTHROPIC_API_KEY` | Understanding what the shopkeeper says and reading photos of the paper notebook | Voice doesn't work; manual entry still works |
| `OPENAI_API_KEY` or `TRANSCRIBE_URL` | Speech to text | Same as above |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` | Messages and statements | Messages are logged as "failed" |
| `TWILIO_*` | Login code by SMS | The code is written to the server log |
| `PAYMENTS_WEBHOOK_SECRET` | Receiving payments from Bankily, Masrvi and Sedad | The integration is disabled |

### WhatsApp
In Meta Business Manager, create the templates `kredi_consent_request`, `kredi_statement`, `kredi_reminder` and `kredi_entry_notice`, each with a single `{{1}}` variable in the body, in Arabic. Point the webhook to `/webhooks/whatsapp`.

### Hassaniya
No off-the-shelf tool understands Hassaniya well today. Start with `gpt-transcribe`, collect real recordings from shops (with the shopkeepers' consent), then fine-tune Whisper on them and put its URL in `TRANSCRIBE_URL`. The server sends the audio there and expects `{ "text": "..." }`.

## Rules built into the code
- **No amount from the shopkeeper = nothing added to the account.** An entry without a price goes to "No price" and does not count in the balance (`server/src/services/ledger.js`).
- **The AI never invents a number:** every amount must appear word for word in what the shopkeeper said, otherwise it is dropped (`enforceNoInventedAmounts` in `server/src/services/ai.js`).
- **Nothing is saved before confirmation:** voice only returns suggestions; the app saves after the shopkeeper taps "Correct".
- **Amounts are stored as integers in old ouguiya**, and displayed in the currency the shopkeeper chooses.
- **An entry and its balance update happen in a single transaction.**
- **The audit log can't be edited or deleted**, and every edit requires a reason.
- **Offline sync is safe:** every entry has a `clientId`, so sending it twice doesn't duplicate it.
- **A payment from an unknown number is never guessed:** it waits for the shopkeeper to say who it is for.

## Screens (22)
1 Dashboard · 2 Recording · 3 Confirmation · 4 How much? · 5 Who is it? · 6 Customers · 7 Customer account · 8 Statement · 9 No price · 10 Dictionary · 11 Lock (face + PIN) · 12 Workers and permissions · 13 Audit log · 14 Customer page "Dinak" (web) · 15 Security and trust · 16 Importing the old notebook · 17 Family account · 18 Bad debts · 19 Suppliers · 20 Phone payments · 21 Changing phones (sign in with the same number) · 22 Customer consent
+ Manual entry, new customer, customer reports.
