// Public judge demo switch. NORMAL local/Docker/owner use: leave this as null (nothing in the app changes).
// The separately deployed public judge demo replaces this file with, for example:
//   window.BOLKHATA_JUDGE = { enabled: true, endsAt: '2026-12-13T18:30:00Z', sourceUrl: 'https://github.com/Gopal432hz/bolkhata-wispr' }; // sourceUrl is optional: that address is the built-in default
// Judge mode: no owner account mode, no cloud/sign-in client, fictional browser-only records, a guest session from /api/judge-start, Gemini only after the visitor
// presses Start demo AND ticks the opt-in in Settings.
window.BOLKHATA_JUDGE = null;
