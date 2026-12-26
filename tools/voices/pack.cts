// A voice as one file for the app (renderer/voices/<id>.pack, read by renderer/recorded.ts): the cut recordings (cut.py) as Ogg Opus.
// node tools/node-ts.cts --electron tools/voices/pack.cts <cut.bin> <cut.json> <out.pack>   (Electron's own Opus encoder, in a hidden window)
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path');
const [bin, index, out] = process.argv.slice(-3).map((p: string) => path.resolve(p));
const BITRATE = 16000;

// ---- Ogg (RFC 3533) with Opus in it (RFC 7845) ----
const CRC = Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
function page(packets: Buffer[], granule: number, seq: number, flags: number) {
  const lacing = packets.flatMap(p => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]),
    head = Buffer.alloc(27 + lacing.length);
  head.write('OggS', 0);
  head[5] = flags;
  head.writeBigInt64LE(BigInt(granule), 6);
  head.writeUInt32LE(1, 14);
  head.writeUInt32LE(seq, 18);
  head[26] = lacing.length;
  lacing.forEach((n: number, i: number) => (head[27 + i] = n));
  const b = Buffer.concat([head, ...packets]);
  let crc = 0;
  for (const x of b) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ x) & 255]) >>> 0;
  b.writeUInt32LE(crc >>> 0, 22);
  return b;
}
// packets of 20 ms; samples: how many of 48 kHz there are really (the end of the last packet is left out)
function ogg(packets: Buffer[], head: Buffer, samples: number) {
  const tags = Buffer.concat([Buffer.from('OpusTags'), Buffer.from([4, 0, 0, 0]), Buffer.from('SFTV'), Buffer.alloc(4)]),
    skip = head.readUInt16LE(10),
    pages = [page([head], 0, 0, 2), page([tags], 0, 1, 0)];
  let group: Buffer[] = [],
    laces = 0,
    at = 0;
  packets.forEach((p, i) => {
    const n = Math.floor(p.length / 255) + 1;
    if (laces + n > 255) {
      pages.push(page(group, at, pages.length, 0));
      group = [];
      laces = 0;
    }
    group.push(p);
    laces += n;
    at += 960;
    if (i === packets.length - 1) pages.push(page(group, Math.min(at, skip + samples), pages.length, 4));
  });
  return Buffer.concat(pages);
}

// in the hidden window: every recording through the encoder; returns [head, ...packets] in base64
const encode = `async (list, rate, bitrate) => {
  const b64 = u => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
  const out = [];
  for (const s of list) {
    const raw = Uint8Array.from(atob(s), c => c.charCodeAt(0)), pcm = new Int16Array(raw.buffer), packets = [];
    let head = null, bad = null;
    const enc = new AudioEncoder({ output: (c, m) => { const u = new Uint8Array(c.byteLength); c.copyTo(u); packets.push(b64(u));
      if (m && m.decoderConfig && m.decoderConfig.description) { const d = m.decoderConfig.description; head = b64(new Uint8Array(d.buffer || d, d.byteOffset || 0, d.byteLength)); } }, error: e => { bad = e; } });
    enc.configure({ codec: 'opus', sampleRate: rate, numberOfChannels: 1, bitrate, opus: { application: 'voip', signal: 'voice', complexity: 10, frameDuration: 20000 } });
    const pad = new Int16Array(pcm.length + rate / 25); pad.set(pcm); // (the encoder looks ahead: the last sounds come out with the silence after them)
    const f32 = Float32Array.from(pad, x => x / 32768);
    enc.encode(new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: f32.length, numberOfChannels: 1, timestamp: 0, data: f32 }));
    await enc.flush(); enc.close();
    if (bad) throw bad;
    out.push([head, ...packets]);
  }
  return out;
}`;

app.whenReady().then(async () => {
  try {
    const list = JSON.parse(fs.readFileSync(index, 'utf8')),
      pcm = fs.readFileSync(bin),
      keys = Object.keys(list.clips),
      win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
    await win.loadFile(path.join(__dirname, 'blank.html'));
    const clips: Record<string, [number, number]> = {},
      data: Buffer[] = [];
    let at = 0;
    for (let i = 0; i < keys.length; i += 100) {
      const some = keys.slice(i, i + 100),
        sounds = some.map(k => pcm.subarray(list.clips[k][0] * 2, (list.clips[k][0] + list.clips[k][1]) * 2).toString('base64'));
      const done = await win.webContents.executeJavaScript(`(${encode})(${JSON.stringify(sounds)}, ${list.rate}, ${BITRATE})`);
      done.forEach((x: string[], j: number) => {
        const [head, ...packets] = x.map(s => Buffer.from(s, 'base64')),
          b = ogg(packets, head, list.clips[some[j]][1] * (48000 / list.rate));
        clips[some[j]] = [at, b.length];
        data.push(b);
        at += b.length;
      });
    }
    const head = Buffer.from(JSON.stringify({ rate: list.rate, clips })),
      size = Buffer.alloc(4);
    size.writeUInt32LE(head.length);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.concat([Buffer.from('SFV1'), size, head, ...data]));
    console.log(`${out}: ${keys.length} recordings, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
    app.exit(0);
  } catch (e) {
    console.error(e);
    app.exit(1);
  }
});
