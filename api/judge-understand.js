// Vercel Node.js function (CommonJS) for the public judge demo. See ../judge-core.js. Not configured in this repository: without the server environment it answers 501.
'use strict';
module.exports = require('../judge-core').create().understand;
