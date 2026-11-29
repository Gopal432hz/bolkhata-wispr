// Vercel Node.js function (CommonJS). Same logic as every other host: see ../understand-handler.js.
// Not configured anywhere in this repository: until the owner sets the server environment it answers 401/501 and calls nothing.
'use strict';
module.exports = require('../understand-handler').createHandler();
