#!/usr/bin/env python3
"""A fake Carrera Digital 124/132 Control Unit (CU 30352) on a serial port, for trying Timing without a track (phase 0 of the Carrera plan).

Use a com0com pair: this script on one end (COM11), Timing on the other (COM10). It speaks the CU's PC protocol (Carrera_PC_Protocol.md) at
19200 8N1, as renderer/carrerasim.ts does inside the app:
- answers 0 (version), ? (a timer record or the status), T (keys), : (ignore mask), = (clock reset) and J (programming words)
- keeps the CU's ring of 8 timer events: a ninth overwrites the oldest unread one (it says so)
- start light: START once -> 1 (clock 0, mask cleared, tanks full), START again -> 2..6 a second each -> 7 -> 0; a false start 8 then 9
- pit mask and fuel (mode bits 1 fuel, 2 real, 4 pit-lane adapter), a sleep after N minutes without input, a stall
- any firmware string (5321, 5331, 5336, 5337, 5339, 8xxx): below 3.31 no keys, 3.36 the duplicate-time bug, 3.37 on the 18-character
  status, hardware 8 ignores J
- logs every command it is sent, and marks the ones outside Timing's allow-list (version, poll, T1, T2, mask, =101, J words 6/7/17/18)

Needs Python 3 and pyserial (pip install pyserial). Not run by the tests.

    python tools/fakes/cu_fake.py --port COM11 --version 5339 --mode 5

Interactive commands (type help): lap N [sector], burst [n], pit N, falsestart, start, pace, sleep, wake, stall S, drive on|off,
version V, mode M, status, quit.
"""
import argparse
import random
import sys
import threading
import time

try:
    import serial  # pyserial
except ImportError:
    serial = None

ACKS = 'JT:='


def nib(n):
    return chr(0x30 | (n & 15))


def byte(b):
    return nib(b) + nib(b >> 4)


def uint32(v):
    return ''.join(nib(v >> s) for s in (24, 28, 16, 20, 8, 12, 0, 4))


def checksum(data):
    """the checksum of the characters after the command letter (the letter is left out)"""
    return nib(sum(ord(c) for c in data))


def allowed(cmd):
    """whether Timing's allow-list holds this command (renderer/carreraprotocol.ts encode)"""
    if cmd in ('0', '?', '=101', 'T11', 'T22'):
        return True
    v = [ord(c) & 15 for c in cmd]
    if cmd[:1] == ':' and len(cmd) == 4:
        return cmd[3] == checksum(cmd[1:3])
    if cmd[:1] == 'J' and len(cmd) == 6 and cmd[5] == checksum(cmd[1:5]) and v[4] == 1:
        b = v[1] | v[2] << 4
        word, addr, value = b & 31, b >> 5, v[3]
        return (word == 6 and (1 <= value <= 8 or (value == 9 and addr == 0))) or (word == 7 and value == 1) or (word in (17, 18) and addr == 7)
    return False


class FakeCU:
    def __init__(self, version='5339', mode=0, cars=6, ghost=False, pace=False, check_lanes=False, sleep_min=20.0, pit_s=3.0, log=print):
        self.version = version
        self.mode = mode
        self.check_lanes = check_lanes
        self.sleep_s = sleep_min * 60
        self.pit_s = pit_s
        self.log = log
        self.lock = threading.RLock()
        addrs = list(range(1, cars + 1)) + ([7] if ghost else []) + ([8] if pace else [])
        self.cars = {a: {'lap': 5.0 + a * 0.25, 'noise': 0.3, 'next': None, 'leg': 0, 'pit_until': 0.0, 'last': -1e9} for a in addrs}
        self.drive = True
        self.power_on()

    # ---- the version ----
    def hw(self):
        return int(self.version[0])

    def fw(self):
        return int(self.version[1:])

    def keys(self):
        return self.hw() != 5 or self.fw() >= 331

    def long_status(self):
        return self.hw() != 5 or self.fw() >= 337

    def power_on(self):
        with self.lock:
            self.zero = time.monotonic()
            self.ring = []
            self.overwritten = 0
            self.start = 0
            self.step_at = 0.0
            self.mask = 0
            self.pit_mask = 0
            self.fuel = [15] * 6 + [0, 0]
            self.pace_car = False
            self.asleep = False
            self.stalled_until = 0.0
            self.last_input = time.monotonic()
            self.phase, self.letter, self.params = 'idle', '', ''

    def cu_ms(self):
        return int((time.monotonic() - self.zero) * 1000) & 0xFFFFFFFF

    # ---- events: the ring of 8 ----
    def event(self, addr, sector=1):
        with self.lock:
            now = time.monotonic()
            t = self.cu_ms()
            car = self.cars.get(addr)
            debounce = 0.501 if self.hw() == 5 and self.fw() >= 339 else 0.101
            if car is not None:
                if now - car['last'] < debounce:
                    self.log(f'   car {addr} sensor {sector}: within {debounce * 1000:.0f} ms of its last event, ignored')
                    return
                car['last'] = now
            if self.mask >> (addr - 1) & 1:
                self.log(f'   car {addr} sensor {sector} at {t} ms: masked, no record')
                return
            if self.version == '5336':
                for e in self.ring:
                    if e[0] == addr:
                        self.log(f'   3.36 bug: car {addr}\'s unread event at {e[1]} ms now carries {t} ms (the first is lost)')
                        e[1], e[2] = t, sector
                        break
            if len(self.ring) >= 8:
                old = self.ring.pop(0)
                self.overwritten += 1
                self.log(f'!! ring full: car {old[0]} at {old[1]} ms overwritten (lost {self.overwritten} so far)')
            self.ring.append([addr, t, sector])
            self.last_input = now

    def status(self):
        shown = [f if i < 6 else 0 for i, f in enumerate(self.fuel)] if self.mode & 1 and self.mode & 4 else [0] * 8
        d = ':' + ''.join(nib(f) for f in shown) + nib(self.start) + nib(self.mode) + byte(self.pit_mask) + nib(8)
        if self.long_status():
            d += byte(0)
        return '?' + d + checksum(d)

    def poll_reply(self):
        if self.ring:
            a, t, s = self.ring.pop(0)
            d = nib(a) + uint32(t) + nib(s)
            return '?' + d + checksum(d)
        return self.status()

    # ---- the commands ----
    def execute(self, letter, params):
        cmd = letter + params
        ok_sum = len(params) < 2 or checksum(params[:-1]) == params[-1]
        if letter != '?':
            flag = '' if allowed(cmd) else '   <<< NOT ON THE ALLOW-LIST'
            self.log(f'<- {cmd}{"" if ok_sum else "   (bad checksum)"}{flag}')
        elif not allowed(cmd):
            self.log(f'<- {cmd}   <<< NOT ON THE ALLOW-LIST')
        self.apply(letter, params)

    def apply(self, letter, params):
        v = [ord(c) & 15 for c in params]
        if letter == 'T':
            self.last_input = time.monotonic()
            if not self.keys() or not v:
                return
            if v[0] == 2:
                self.press_start()
            elif v[0] == 1:
                if self.start == 1:
                    self.start = 0
                elif self.start == 0:
                    self.pace_car = not self.pace_car
                    self.log(f'   pace car {"out" if self.pace_car else "in"}')
        elif letter == ':' and len(v) >= 2:
            self.mask = v[0] | v[1] << 4
        elif letter == '=':
            self.zero = time.monotonic()
            self.pit_mask = 0
            self.log('   clock reset')
        elif letter == 'J' and len(v) >= 4:
            if self.hw() != 5:
                self.log('   hardware 8: J ignored')
            else:
                b = v[0] | v[1] << 4
                self.log(f'   word {b & 31} address {b >> 5} value {v[2]} repeat {v[3]}')

    def press_start(self):
        if self.start == 0 or self.start >= 8:
            self.start = 1
            self.zero = time.monotonic()
            self.mask = 0
            self.pace_car = False
            self.fuel[:6] = [15] * 6
            self.log('   start light 1: all red, clock reset, mask cleared')
        elif self.start == 1:
            self.start = 2
            self.step_at = time.monotonic() + 1.0

    def receive(self, data, write):
        """serial bytes from Timing; write(str) sends to Timing"""
        with self.lock:
            now = time.monotonic()
            if self.asleep or now < self.stalled_until:
                return
            for ch in data.decode('latin-1'):
                if ch == '"':
                    self.phase = 'letter'
                elif self.phase == 'letter':
                    self.letter, self.params = ch, ''
                    if ch in '?0':
                        self.execute(ch, '')
                        write((self.poll_reply() if ch == '?' else '0' + self.version + checksum(self.version)) + '$')
                        self.phase = 'idle'
                    elif ch in ACKS:
                        write(ch)
                        self.phase = 'params'
                    else:
                        self.log(f'<- {ch!r}   <<< unknown command, answered #')
                        write('#')
                        self.phase = 'idle'
                elif self.phase == 'params':
                    if ch == '$':
                        self.execute(self.letter, self.params)
                        write('$')
                        self.phase = 'idle'
                    else:
                        self.params += ch

    # ---- time ----
    def tick(self):
        with self.lock:
            now = time.monotonic()
            if self.sleep_s and not self.asleep and now - self.last_input > self.sleep_s:
                self.asleep = True
                self.log('!! asleep (no key or car for a while): no answers until "wake"')
            if self.asleep:
                return
            if 2 <= self.start <= 7 and now >= self.step_at:
                self.start = 0 if self.start == 7 else self.start + 1
                self.step_at = now + (0.2 if self.start == 7 else 1.0)
                if self.start == 0:
                    self.log('   lights out: GO')
            elif self.start == 8 and now >= self.step_at:
                self.start = 9
            sectors = [2, 3, 1] if self.check_lanes else [1]
            for a, c in self.cars.items():
                drives = self.drive and self.start == 0 and (a != 8 or self.pace_car)
                if not drives:
                    c['next'] = None
                    continue
                if c['pit_until']:
                    if now < c['pit_until']:
                        if self.mode & 1 and a <= 6:
                            self.fuel[a - 1] = min(15, self.fuel[a - 1] + 1) if random.random() < 0.02 else self.fuel[a - 1]
                        continue
                    c['pit_until'] = 0.0
                    self.pit_mask &= ~(1 << (a - 1))
                    c['next'] = None
                leg = lambda: (c['lap'] + (random.random() - 0.5) * 2 * c['noise']) / len(sectors)
                if c['next'] is None:
                    c['next'] = now + leg()
                if now < c['next']:
                    continue
                sector = sectors[c['leg'] % len(sectors)]
                c['leg'] += 1
                self.event(a, sector)
                if sector == 1 and self.mode & 1 and a <= 6:
                    self.fuel[a - 1] = max(0, self.fuel[a - 1] - 1)
                c['next'] = now + leg()

    # ---- the interactive commands ----
    def pit(self, addr):
        with self.lock:
            if addr not in self.cars or addr > 6:
                return
            if self.mode & 4:
                self.pit_mask |= 1 << (addr - 1)
            self.cars[addr]['pit_until'] = time.monotonic() + self.pit_s

    def false_start(self):
        with self.lock:
            if 2 <= self.start <= 7:
                self.start = 8
                self.step_at = time.monotonic() + 0.5
                return True
            return False


def main():
    ap = argparse.ArgumentParser(description='A fake Carrera Digital Control Unit on a serial port (com0com).')
    ap.add_argument('--port', default='COM11')
    ap.add_argument('--version', default='5339', help='5321, 5331, 5336, 5337, 5339 or 8xxx')
    ap.add_argument('--mode', type=int, default=0, help='status mode bits: 1 fuel, 2 real fuel, 4 pit-lane adapter, 8 lap counter')
    ap.add_argument('--cars', type=int, default=6)
    ap.add_argument('--ghost', action='store_true', help='a ghost car (address 7)')
    ap.add_argument('--pace', action='store_true', help='a pace car (address 8), out after PACE CAR (T1)')
    ap.add_argument('--check-lanes', action='store_true', help='sensors 2 and 3 on every lap')
    ap.add_argument('--sleep-min', type=float, default=20.0, help='minutes without input before the CU sleeps (0 = never)')
    ap.add_argument('--no-drive', action='store_true', help='cars only cross on "lap" and "burst"')
    args = ap.parse_args()
    if serial is None:
        sys.exit('pyserial is missing: pip install pyserial')
    port = serial.Serial(args.port, 19200, bytesize=8, parity='N', stopbits=1, timeout=0.005)
    t0 = time.monotonic()

    def log(msg):
        print(f'{time.monotonic() - t0:9.3f}  {msg}', flush=True)

    cu = FakeCU(args.version, args.mode, args.cars, args.ghost, args.pace, args.check_lanes, args.sleep_min, log=log)
    cu.drive = not args.no_drive
    stop = threading.Event()

    def write(s):
        port.write(s.encode('latin-1'))

    def reader():
        while not stop.is_set():
            data = port.read(64)
            if data:
                cu.receive(data, write)

    def ticker():
        while not stop.is_set():
            cu.tick()
            time.sleep(0.01)

    threading.Thread(target=reader, daemon=True).start()
    threading.Thread(target=ticker, daemon=True).start()
    log(f'fake CU {args.version} on {args.port}, mode {args.mode}, {len(cu.cars)} cars. Type help.')
    for line in sys.stdin:
        f = line.split()
        if not f:
            continue
        c = f[0].lower()
        try:
            if c in ('quit', 'exit'):
                break
            elif c == 'help':
                print(__doc__.split('Interactive commands')[1])
            elif c == 'lap':
                cu.event(int(f[1]), int(f[2]) if len(f) > 2 else 1)
            elif c == 'burst':
                n = int(f[1]) if len(f) > 1 else 12
                for i in range(n):
                    cu.event(1 + i % 6, 1)
                    time.sleep(0.11)
                log(f'burst of {n}: {len(cu.ring)} unread, {cu.overwritten} overwritten')
            elif c == 'pit':
                cu.pit(int(f[1]))
            elif c == 'falsestart':
                log('false start' if cu.false_start() else 'no countdown running')
            elif c == 'start':
                with cu.lock:
                    cu.press_start()
            elif c == 'pace':
                with cu.lock:
                    cu.apply('T', '11')
            elif c == 'sleep':
                cu.asleep = True
            elif c == 'wake':
                cu.asleep = False
                cu.last_input = time.monotonic()
            elif c == 'stall':
                cu.stalled_until = time.monotonic() + float(f[1] if len(f) > 1 else 5)
            elif c == 'drive':
                cu.drive = len(f) < 2 or f[1] == 'on'
            elif c == 'version':
                cu.version = f[1]
            elif c == 'mode':
                cu.mode = int(f[1])
            elif c == 'status':
                log(f'start {cu.start} mask {cu.mask:08b} pit {cu.pit_mask:08b} fuel {cu.fuel[:6]} unread {len(cu.ring)} '
                    f'overwritten {cu.overwritten} clock {cu.cu_ms()} ms{" ASLEEP" if cu.asleep else ""}')
            else:
                print('unknown; type help')
        except (IndexError, ValueError):
            print('missing or bad number; type help')
    stop.set()
    port.close()


if __name__ == '__main__':
    main()
