// node record.mjs <kokoro voice>: every recording of keys.json that is not there yet, as raw sound (24 kHz, 16-bit, mono) in raw2/<voice>/.
// Runs in the folder that has kokoro-js and the model (README.md). names.json gets the file name of every key. A file named "pause" makes it wait.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { kokoro } from './kokoro.mjs';
import { say } from './say.mjs';

const voice = process.argv[2],
  folder = 'raw2/' + voice,
  nameOf = text => crypto.createHash('sha1').update(text).digest('hex').slice(0, 16),
  keys = JSON.parse(fs.readFileSync('keys.json', 'utf8'));
fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync('names.json', JSON.stringify(Object.fromEntries(keys.map(k => [k, nameOf(say(k))]))));
const tts = await kokoro();
let made = 0;
for (const text of new Set(keys.map(say))) {
  const file = `${folder}/${nameOf(text)}.s16`;
  if (fs.existsSync(file)) continue;
  while (fs.existsSync('pause')) await new Promise(r => setTimeout(r, 1000));
  const { audio } = await tts.generate(text, { voice }),
    pcm = Int16Array.from(audio, x => Math.max(-1, Math.min(1, x)) * 32767);
  fs.writeFileSync(file + '.tmp', Buffer.from(pcm.buffer));
  fs.renameSync(file + '.tmp', file);
  if (++made % 50 === 0) console.log(voice, made);
}
console.log(voice, 'finished:', made, 'new');
