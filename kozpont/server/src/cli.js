// Parancssori segéd a szerverhez (ugyanezek a parancsok a futó szerver konzolján is működnek):
//   npm run cli -- admin <játékosnév>          adminná teszi
//   npm run cli -- support <játékosnév>        supporttá teszi
//   npm run cli -- credits <játékosnév> <kredit> [indok]
//   npm run cli -- server-key                  új szerverkulcsot generál
//   npm run cli -- seed                        mintatermékeket és -hírt hoz létre (üres boltba)
import { openDb } from './db.js';
import { runCommand } from './commands.js';

const [cmd, ...args] = process.argv.slice(2);
openDb();
try {
  console.log(runCommand(cmd, args));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
