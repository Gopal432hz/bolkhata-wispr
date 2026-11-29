# BolKhata

A voice-first assistant for a small neighbourhood shop (kirana): record customer credit and money received, keep a stock and brand-request list, and ask questions about the saved records, in Hindi and English. It works on a phone or desktop browser. This is a **fictional-data prototype**, not a production shop service: please do not enter real customer details.

## Run it (no keys, no accounts)

```
docker compose up
```

Open http://localhost:8080 once the image has built. The default build is local-only and needs no `.env` file, API key, account or database. The first build downloads pinned browser libraries, OCR language data and speech assets, so it needs internet access.

Without Docker you need Node.js 22 and the assets from `scripts/fetch-browser-assets.sh`:

```
sh scripts/fetch-browser-assets.sh   # downloads into public/vendor and public/licenses (ignored by git)
node server.js                        # http://localhost:8080
```

## What it does

1. **Transactions.** Speak or type one entry ("Ramesh ko 120 rupaye udhaar", "Sunita ne 50 jama kiye"). Press Save to open a review screen, check the customer, amount and direction, then confirm. Nothing is saved before that confirmation. Same-named customers are never merged silently, amounts are exact, and anything unclear (who owes whom, negation, future or conditional wording) is asked, not guessed.
2. **Stock.** Speak or type one stock note ("biscuits khatam", "3 customers asked for ABC brand"). Review the item, brand, pack, quantity and request count, then confirm. Missing details are never invented.
3. **Questions.** Ask about a customer's balance, entries, payments, pending stock or the shop summary. Answers are computed from the saved records on the device and read aloud. Questions about dates or periods are not supported and say so.
4. **Reminders.** Owner-only reminders and payment reminders that show while the app is open. No customer or supplier is contacted and nothing is ordered or sent.
5. **Photos.** Reads printed words from a product label (not the look of a product) in the browser; you check the words before anything is saved.
6. **Settings.** Optional features, voice choice, how dictation works, clearing the ledger and stock, and open-source notices.

A new install starts empty. Records live in the browser (`localStorage`) unless an optional signed-in account is configured; clearing browser data can lose local records.

## Optional features (all off by default)

Optional environment names (placeholders only; nothing here is a secret):

| Purpose | Names |
|---|---|
| Local server | `PORT`, `BOLKHATA_DATA_DIR` |
| Optional AI-assisted understanding (server side) | `BOLKHATA_LLM_ENABLED`, `BOLKHATA_LLM_API_KEY`, `BOLKHATA_LLM_MODEL`, `BOLKHATA_LLM_ENDPOINT`, `BOLKHATA_LLM_USD_CAP`, `BOLKHATA_LLM_TOTAL_CAP`, `BOLKHATA_LLM_PRICE_IN_PER_M`, `BOLKHATA_LLM_PRICE_OUT_PER_M`, `BOLKHATA_LLM_MAX_INPUT_TOKENS`, `BOLKHATA_LLM_MAX_OUTPUT_TOKENS`, `BOLKHATA_LLM_THINKING`, `BOLKHATA_LLM_BROAD`, `BOLKHATA_LLM_BUDGET_FILE` |
| Hosted function (Supabase-verified owner sign-in and database budget) | `BOLKHATA_SUPABASE_URL`, `BOLKHATA_SUPABASE_ANON_KEY`, `BOLKHATA_SUPABASE_SERVICE_KEY`, `BOLKHATA_OWNER_IDS`, `BOLKHATA_ALLOWED_ORIGINS` |

With none of these set, shop-record interpretation and storage are local. Browser dictation may send audio to the browser maker, as noted below. The first asset download also needs the internet. The optional AI assist, when a deployer enables it, is also off per device until the owner ticks it in Settings, sends only the one current note or question, and never the ledger, customer list, history or balances. `supabase/llm-budget.sql` is a schema draft for the database-side budget; it has no effect until someone runs it.

## Tests

```
node --test test/*.test.js
npm install --prefix /tmp/bk-qa jsdom@26
NODE_PATH=/tmp/bk-qa/node_modules node --test qa/*.test.js
```

The UI tests use a fake speech engine and fake service clients; none calls a real provider.

## Dependencies and notices

Offline rule-based parser and ledger; Tesseract OCR; eSpeak NG speech; optional Supabase for a signed-in account. See `THIRD-PARTY-NOTICES.md` for licenses and source links (eSpeak NG is GPL-3.0-or-later; Tesseract is Apache-2.0). Browser speech recognition, if you use it, is provided by your browser and may send audio to its maker.

## License

BolKhata application code is licensed under GNU GPL version 3 or, at your option, any later version (GPL-3.0-or-later). See LICENSE. Third-party components retain their own copyright and license notices; see THIRD-PARTY-NOTICES.md and SPEECH-SOURCE.md. This grants no rights to private shop records or account credentials.

## Hosted judge trial

The isolated judge link opens directly on Transactions. Its guest session is created only on the first interpretation request, never on page load. Only the current note or question is sent for assisted interpretation. Saved records remain in this browser. The private owner deployment keeps separate signed-in cloud storage and optional assistance controls.

Switching sections discards unsaved words and reviews, not saved records. Use Back/Edit within a section to keep editing a review. Questions include an exact saved-customer balance picker. Reminders show dated dues first and other owner tasks separately.
