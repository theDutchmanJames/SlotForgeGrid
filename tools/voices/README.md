# The recorded voices

Heart, Emma, Michael and George (`renderer/voices/*.pack`) are recordings made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0).
Kokoro itself is not part of the app. The recordings are made in a folder of their own, outside this repository, that has `kokoro-js` 1.2.1
and the model `onnx-community/Kokoro-82M-v1.0-ONNX` (fp32, voices `af_heart`, `bf_emma`, `am_michael`, `bm_george`). Copy these scripts to a folder of your own and set
`KOKORO` to the folder with kokoro-js, which is only read. Grid's folder is `CLAUDE/kokoro-grid`; the numbers, times and sentences without a car came from
Timing's recordings, the rest is recorded for Grid. `Car 1` to `Car 39` are recordings of their own, joined to the sentence.

After a change of a ready-made sentence (`tests/recorded.test.ts` says when a recording is missing):

1. `node tools/node-ts.cts tools/voices/keys.cts --print > keys.json`: every recording the calls need, from the plan the app uses (`renderer/recorded.ts`).
2. `node record.mjs af_heart` (and the other three): records what is not there yet. Hours for everything, minutes for a few sentences.
3. `python cut.py names.json raw2/af_heart packs/heart.bin packs/heart.json`: silence off, all equally loud.
4. `node alts.mjs heart`, then `check.ps1 heart 0 1`: Windows speech recognition listens to every recording, with light room noise. `again.mjs` records the ones it calls BAD once more, slower. Loose words such as "off." stay BAD: listen to those yourself.
5. `python joined.py`, then `check.ps1 heart-joined 0 1`: is every car number understood in a sentence? (A loose "Car 4," is hard for Windows.)
6. `node tools/node-ts.cts --electron tools/voices/pack.cts packs/heart.bin packs/heart.json renderer/voices/heart.pack`.
