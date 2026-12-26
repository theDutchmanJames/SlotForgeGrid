// Kokoro, from the folder that has kokoro-js 1.2.1 in node_modules and the model in models (KOKORO, or the folder this runs in). It is only read.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function kokoro() {
  const folder = path.resolve(process.env.KOKORO || '.'),
    load = p => import(pathToFileURL(path.join(folder, 'node_modules', p)).href),
    pkg = JSON.parse(fs.readFileSync(path.join(folder, 'node_modules/kokoro-js/package.json'), 'utf8')),
    entry = pkg.exports?.node?.import ?? pkg.exports?.import ?? pkg.module ?? pkg.main,
    { env, StyleTextToSpeech2Model, AutoTokenizer } = await load('@huggingface/transformers/dist/transformers.node.mjs'),
    { KokoroTTS } = await load('kokoro-js/' + (typeof entry === 'string' ? entry : entry.default)),
    model = 'onnx-community/Kokoro-82M-v1.0-ONNX',
    options = { dtype: 'fp32', device: 'cpu', session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 } };
  env.allowRemoteModels = false;
  env.localModelPath = path.join(folder, 'models') + path.sep;
  return new KokoroTTS(await StyleTextToSpeech2Model.from_pretrained(model, options), await AutoTokenizer.from_pretrained(model));
}
