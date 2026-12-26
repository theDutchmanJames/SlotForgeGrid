// node again.mjs <kokoro voice> <voice pack name> [use]: the recordings that speech recognition does not understand (weak.json, { "george": ["33.", ...] })
// once more, slower and without the hyphen of "thirty-three", in raw2/<voice>-<way>/. Check those like a voice of their own (README.md);
// "use" puts the ways that were understood (check-<name>-<way>-0.tsv) in place of the first recording.
import fs from 'node:fs';
import { kokoro } from './kokoro.mjs';
import { say } from './say.mjs';

const [voice, name, use] = process.argv.slice(2),
  names = JSON.parse(fs.readFileSync('names.json', 'utf8')),
  keys = JSON.parse(fs.readFileSync('weak.json', 'utf8'))[name] || [],
  WAYS = { slow: [0.85, t => t], loose: [0.9, t => t.replace(/ty-/g, 'ty ')], slower: [0.75, t => t.replace(/ty-/g, 'ty ')] };
if (use) {
  const best = {};
  for (const way of Object.keys(WAYS))
    for (const line of fs.readFileSync(`check-${name}-${way}-0.tsv`, 'utf8').split(/\r?\n/)) {
      const [result, sure, key] = line.replace(/^\uFEFF/, '').split('\t');
      if (result === 'ok' && keys.includes(key) && !(best[key]?.[0] >= Number(sure))) best[key] = [Number(sure), way];
    }
  for (const [key, [, way]] of Object.entries(best))
    fs.copyFileSync(`raw2/${voice}-${way}/${names[key]}.s16`, `raw2/${voice}/${names[key]}.s16`);
  console.log(name, 'better:', Object.keys(best).length, 'of', keys.length, 'left:', keys.filter(k => !best[k]).join(' | '));
} else {
  const tts = await kokoro();
  for (const [way, [speed, change]] of Object.entries(WAYS)) {
    const folder = `raw2/${voice}-${way}`;
    fs.mkdirSync(folder, { recursive: true });
    for (const key of keys) {
      const { audio } = await tts.generate(change(say(key)), { voice, speed });
      fs.writeFileSync(
        `${folder}/${names[key]}.s16`,
        Buffer.from(Int16Array.from(audio, x => Math.max(-1, Math.min(1, x)) * 32767).buffer)
      );
    }
  }
  console.log(name, keys.length);
}
