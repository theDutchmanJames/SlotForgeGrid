#!/usr/bin/env python3
"""A fake Slot.it oXigen dongle on a serial port, for trying SlotForge Digital without the hardware.

Run it on one end of a com0com pair (for example COM10) and point SlotForge Digital at the other end (COM11).
It follows ..\\Oxigen\\oXigen_PC_Protocol.md (the section numbers below are that document's):

  * answers the version query (06 06 06 06 ...) with "04 0F 00 00 00" (--version), or ACTIVENOT (--not-activated)
  * stays quiet until the sync frame (0F FF ..., or 61 ...), then sends one 13-byte record every 10 ms, the cars in turn
  * obeys the race state of the PC's frames: the cars drive in run, flag and free race and stand in stop and pause;
    Start after Stop zeroes the laps and the race timer; the race timer stands in a pause
  * logs every PC frame, decoded: state, pit rule, max speed, commands
  * quirks: laps made in a pause are held and sent at once on resume, lap time 0 after a reset, the short-lap flag,
    a yellow-dongle mode (records only after each PC frame, up to 3 behind a length byte) and a 4.01/4.10a CRC mode
    (an XOR byte after every record)

Commands, typed while it runs (ID = controller ID):
  lap ID              a line crossing now (also in a pause: held until resume)
  pit ID [on|off]     in or out of the pit lane
  reset ID            controller reset: the flag for 2 s, the next lap with lap time 0
  link ID             the link flag for 2 s
  trackcall ID        the track-call flag for 2 s
  battery ID [on|off] controller battery low
  deslot ID [on|off]  the car off the track
  offline ID [on|off] the controller sends nothing
  miss ID [N]         the next lap's records are lost: the total jumps by N + 1
  glitch ID TOTAL     one corrupt record with a wrong total
  short ID            the next lap carries the short-lap flag
  auto on|off         the cars lap by themselves (on by default)
  status              the cars and the race state
  quit

Needs Python 3 and pyserial (pip install pyserial). Not run by the test suite.
"""
import argparse
import random
import sys
import threading
import time

try:
    import serial  # pyserial
except ImportError:  # pragma: no cover
    sys.exit('This needs pyserial: pip install pyserial')

TICKS_PER_SECOND = 99.25
STATES = {0x01: 'stop', 0x03: 'run', 0x04: 'pause', 0x05: 'flag', 0x15: 'flag-nolane'}
MOVING = ('run', 'flag', 'flag-nolane', 'free')
COMMANDS = {1: 'pit speed', 2: 'max speed', 3: 'min speed', 4: 'RF power', 5: 'max brake', 7: 'min lap'}
HOLD = 2.0


class Car:
    def __init__(self, cid, lap_s):
        self.id = cid
        self.lap_s = lap_s
        self.laps = 0
        self.shown = 0  # the total the records show (held in a pause)
        self.ticks = 0
        self.instant = 0
        self.last_cross = 0
        self.next = None
        self.remaining = None
        self.pit = False
        self.on_track = True
        self.battery = False
        self.offline = False
        self.reset_until = 0.0
        self.link_until = 0.0
        self.call_until = 0.0
        self.zero_next = False
        self.short_next = False
        self.short = False
        self.miss = 0
        self.glitch = None


class Dongle:
    def __init__(self, a):
        self.a = a
        self.port = serial.Serial(a.port, 9600, timeout=0.005)
        self.cars = [Car(i + 1, a.lap + i * 0.25) for i in range(a.cars)]
        self.state = 'stop'
        self.synced = False
        self.timer = 0  # cs, 24 bits
        self.auto = True
        self.rr = 0
        self.lock = threading.Lock()
        self.rx = bytearray()
        self.running = True

    # ---- the dongle's records (section 5) ----
    def record(self, c, now):
        laps = c.glitch if c.glitch is not None else c.shown
        c.glitch = None
        laps &= 0xFFFF
        b = bytearray(13)
        b[0] = 0x80 | (0x01 if now < c.reset_until else 0) | (0x02 if now < c.link_until else 0) | (0x10 if c.pit else 0)
        b[1] = c.id
        b[2], b[3] = (c.ticks >> 8) & 255, c.ticks & 255
        b[4] = 0  # the lap-trigger delay: 0 in every record of the real race log
        b[5], b[6] = laps & 255, laps >> 8  # little-endian
        b[7] = (0x80 if c.on_track else 0) | (0x50 if self.state in MOVING and c.on_track else 0)
        b[8] = 0x10  # controller firmware 4.16
        b[9] = (0x04 if c.battery else 0) | (0x08 if now < c.call_until else 0) | (0x10 if c.short else 0)
        b[10], b[11], b[12] = (c.instant >> 16) & 255, (c.instant >> 8) & 255, c.instant & 255
        if self.a.crc:
            x = 0
            for v in b:
                x ^= v
            b.append(x)
        return bytes(b)

    def send(self, data):
        try:
            self.port.write(data)
        except serial.SerialException as e:
            print('write failed:', e)

    def next_cars(self, n):
        out = []
        for _ in range(len(self.cars)):
            if len(out) >= n:
                break
            c = self.cars[self.rr % len(self.cars)]
            self.rr = (self.rr + 1) % len(self.cars)
            if not c.offline:
                out.append(c)
        return out

    def noisy(self, c):
        return max(1.5, c.lap_s + random.uniform(-0.25, 0.25))

    def cross(self, c, now):
        cs = max(1, self.timer - c.last_cross)
        c.laps += 1 + c.miss
        c.miss = 0
        c.ticks = 0 if c.zero_next else min(0xFFFF, round(cs / 100 * TICKS_PER_SECOND))
        c.zero_next = False
        c.short, c.short_next = c.short_next, False
        c.instant = c.last_cross = self.timer
        if self.state in MOVING or self.a.pause_laps == 'live':
            c.shown = c.laps
        if c.next is not None:
            c.next = now + self.noisy(c)
        print(f'  car {c.id}: lap {c.laps} ({c.ticks} ticks, timer {c.instant} cs){" [held]" if c.shown != c.laps else ""}')

    # ---- the PC's frames (section 4) ----
    def set_state(self, new, now):
        prev = self.state
        if prev == new:
            return
        self.state = new
        if prev == 'stop' and new == 'run':
            self.timer = 0
            for i, c in enumerate(self.cars):
                c.laps = c.shown = c.ticks = c.instant = c.last_cross = 0
                c.remaining = None
                c.next = now + self.noisy(c) + i * 0.18
            print('  Start after Stop: laps and race timer zeroed')
            return
        if new in MOVING and prev not in MOVING:
            for i, c in enumerate(self.cars):
                c.shown = c.laps
                c.next = now + (c.remaining if c.remaining is not None else self.noisy(c) + i * 0.18)
                c.remaining = None
        elif new not in MOVING and prev in MOVING:
            for c in self.cars:
                c.remaining = None if c.next is None else max(0.0, c.next - now)
                c.next = None

    def frame(self, f, now):
        h = ' '.join(f'{b:02X}' for b in f)
        if f[0] == 6 and f[1] == 6 and f[2] == 6:
            print(f'PC  {h}  version query')
            if self.a.not_activated:
                self.send(b'ACTIVENOT')
            else:
                self.send(bytes([self.a.version[0], self.a.version[1], 0, 0, 0]))
            return
        free = f[0] == 0x0F and f[1] == 0xFF
        state = 'free' if free else STATES.get(f[0] & 0x1F)
        if not state:
            print(f'PC  {h}  (unknown state byte)')
            return
        bits = 0 if free else f[0] & 0x60
        pit = 'not counted' if bits in (0x60, 0x40) else 'count at exit' if bits == 0x20 else 'count at entry'
        parts = [state, pit, f'max speed {f[1]}']
        if f[3] & 0x7F:
            parts.append(f'global {COMMANDS.get(f[3] & 0x7F, "?")} = {f[4]}')
        if f[5] & 0x7F:
            parts.append(f'car {f[2]} {COMMANDS.get(f[5] & 0x7F, "?")} = {f[6]}')
        if f[7] & 0x80:
            parts.append('PWM mean')
        if f[8] or f[9] or f[10]:
            parts.append(f'PC timer {(f[8] << 16) | (f[9] << 8) | f[10]} cs')
        sync = free or f[0] == 0x61
        if sync and not self.synced:
            parts.append('SYNC: data flow starts')
            self.synced = True
        print(f'PC  {h}  ' + ', '.join(parts))
        self.set_state(state, now)
        if self.a.yellow and self.synced and not self.a.not_activated:
            cars = self.next_cars(3)
            if cars:
                recs = b''.join(self.record(c, now) for c in cars)
                self.send(bytes([13 * len(cars)]) + recs)

    # ---- the loops ----
    def reader(self):
        while self.running:
            try:
                data = self.port.read(64)
            except serial.SerialException as e:
                print('read failed:', e)
                return
            if not data:
                continue
            with self.lock:
                self.rx += data
                while len(self.rx) >= 11:
                    f = bytes(self.rx[:11])
                    del self.rx[:11]
                    self.frame(f, time.monotonic())

    def streamer(self):
        t = time.monotonic()
        while self.running:
            t += 0.010
            delay = t - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            with self.lock:
                now = time.monotonic()
                if self.state in MOVING:
                    self.timer = (self.timer + 1) % 0x1000000
                for c in self.cars:
                    if self.auto and c.next is not None and now >= c.next:
                        self.cross(c, now)
                if self.synced and not self.a.yellow and not self.a.not_activated:
                    cars = self.next_cars(1)
                    if cars:
                        self.send(self.record(cars[0], now))

    def car(self, cid):
        for c in self.cars:
            if c.id == cid:
                return c
        print('no car', cid)
        return None

    def command(self, line):
        w = line.split()
        if not w:
            return
        cmd, args = w[0].lower(), w[1:]
        flag = (args[1].lower() != 'off') if len(args) > 1 else True
        now = time.monotonic()
        with self.lock:
            if cmd == 'quit':
                self.running = False
            elif cmd == 'auto':
                self.auto = not args or args[0].lower() != 'off'
            elif cmd == 'status':
                print(f'state {self.state}, synced {self.synced}, timer {self.timer} cs')
                for c in self.cars:
                    print(f'  car {c.id}: laps {c.laps} (shown {c.shown}), pit {c.pit}, on track {c.on_track}, battery low {c.battery}, offline {c.offline}')
            elif cmd in ('lap', 'pit', 'reset', 'link', 'trackcall', 'battery', 'deslot', 'offline', 'miss', 'glitch', 'short'):
                if not args or not args[0].isdigit():
                    print('which controller ID?')
                    return
                c = self.car(int(args[0]))
                if not c:
                    return
                if cmd == 'lap':
                    self.cross(c, now)
                elif cmd == 'pit':
                    c.pit = flag
                elif cmd == 'reset':
                    c.reset_until = now + HOLD
                    c.zero_next = True
                elif cmd == 'link':
                    c.link_until = now + HOLD
                elif cmd == 'trackcall':
                    c.call_until = now + HOLD
                elif cmd == 'battery':
                    c.battery = flag
                elif cmd == 'deslot':
                    c.on_track = not flag
                elif cmd == 'offline':
                    c.offline = flag
                elif cmd == 'miss':
                    c.miss += max(1, int(args[1])) if len(args) > 1 and args[1].isdigit() else 1
                elif cmd == 'glitch':
                    if len(args) < 2 or not args[1].isdigit():
                        print('glitch ID TOTAL')
                        return
                    c.glitch = int(args[1])
                elif cmd == 'short':
                    c.short_next = True
            else:
                print('unknown command (see the top of this file)')


def main():
    p = argparse.ArgumentParser(description='A fake Slot.it oXigen dongle on a serial port (com0com).')
    p.add_argument('--port', default='COM10')
    p.add_argument('--cars', type=int, default=4)
    p.add_argument('--lap', type=float, default=5.2, help='the first car\'s lap time in seconds')
    p.add_argument('--version', default='4.15', help='the version reply, major.minor')
    p.add_argument('--not-activated', action='store_true', help='answer ACTIVENOT')
    p.add_argument('--yellow', action='store_true', help='the yellow dongle: records only after each PC frame')
    p.add_argument('--crc', action='store_true', help='dongle 4.01/4.10a: an XOR byte after every record')
    p.add_argument('--pause-laps', choices=('burst', 'live'), default='burst', help='laps made in a pause: held until resume, or sent at once')
    a = p.parse_args()
    major, _, minor = a.version.partition('.')
    a.version = (int(major), int(minor or 0))
    a.cars = max(1, min(39, a.cars))
    d = Dongle(a)
    print(f'oXigen fake dongle on {a.port}: {a.cars} cars, version {a.version[0]}.{a.version[1]:02d}'
          f'{", yellow" if a.yellow else ""}{", CRC" if a.crc else ""}{", NOT activated" if a.not_activated else ""}. Type "status" or "quit".')
    threading.Thread(target=d.reader, daemon=True).start()
    threading.Thread(target=d.streamer, daemon=True).start()
    try:
        while d.running:
            line = sys.stdin.readline()
            if not line:
                break
            d.command(line)
    except KeyboardInterrupt:
        pass
    d.running = False
    d.port.close()


if __name__ == '__main__':
    main()
