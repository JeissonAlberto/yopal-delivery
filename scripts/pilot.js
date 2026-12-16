process.env.PILOT_ONLY='1';
process.env.DB_FILE ||= require('node:path').resolve(__dirname,'..','piloto.sqlite');
require('../src/server');
