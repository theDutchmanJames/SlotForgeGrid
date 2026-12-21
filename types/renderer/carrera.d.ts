// The types of the Carrera Digital 124/132 link (phase 0): the commands Timing may send to a Control Unit (CU), the frames it reads back
// (renderer/carreraprotocol.ts), the events the tracker makes of them, and the in-app fake Control Unit (renderer/carrerasim.ts).
declare namespace SF {
  /** the link to the CU: the PC-Unit 30349 (serial, 19200 8N1) or AppConnect 30369 (Bluetooth LE) */
  type CarreraTransport = 'serial' | 'ble';
  /** what car programming sets on a car's chip: J word 0, 1 or 2 */
  type CarreraSetting = 'speed' | 'brake' | 'tank';
  /** a command Timing may send: the allow-list. Nothing else can be built (firmware update, other words, B, I) */
  type CarreraCommand =
    | { cmd: 'version' }
    | { cmd: 'poll' }
    /** a key of the CU: 1 = PACE CAR / ESC, 2 = START / ENTER, 3 = no key (keeps the CU awake, C19) */
    | { cmd: 'press'; key: 1 | 2 | 3 }
    /** (C17, C18) the CU's programming keys: 5 SPEED, 6 BRAKE, 7 FUEL, 8 CODE (the Garage's key path and Code a car only) */
    | { cmd: 'cukey'; key: 5 | 6 | 7 | 8 }
    /** (C24) I: the CU answers II9 */
    | { cmd: 'probe' }
    /** the ignore mask: bit n set = car address n+1 gives no timer records */
    | { cmd: 'mask'; mask: number }
    /** = : clear (default true) sets the CU clock to 0 and clears its laps, ranks and ring (=101); best: the CU ranks by best lap (C12) */
    | { cmd: 'reset'; clear?: boolean; best?: boolean }
    /** a programming word, display words only: 6 position tower, 7 finished, 17/18 lap display; 21 at address 7 the lane timing mode (C22).
     * address is 0-based (0-7) */
    | { cmd: 'word'; word: 6 | 7 | 17 | 18 | 21; address: number; value: number }
    /** car programming (J words 0/1/2, repeat 2): the Garage only, never a race. It changes the car's chip. address is 0-based (0-5), value 0-15 */
    | { cmd: 'program'; setting: CarreraSetting; address: number; value: number }
    /** (phase 7, the smart ghost only) host throttle for the driver addresses 1-6 (C, firmware 3.38/3.39): per address null = its controller
     * drives, 0 = held still, 1-15 = throttle; lane: a lane-change press. Each frame lasts about 750 ms, then the address is its controller's again */
    | { cmd: 'throttle'; slots: (number | null)[]; lane?: boolean[] };
  /** what a frame from the CU is (renderer/carreraprotocol.ts decode) */
  type CarreraFrame =
    | { kind: 'version'; raw: string; version: string; hardware: number; firmware: number }
    | { kind: 'timer'; raw: string; address: number; time: number; sector: number }
    | {
        kind: 'status';
        raw: string;
        /** fuel 0-15 for addresses 1-8 */
        fuel: number[];
        /** start light 0-9; 10/11 hardware 8's short-circuit protection (C9) */
        start: number;
        /** mode bits: 1 fuel, 2 real fuel, 4 pit-lane adapter, 8 lap counter */
        mode: number;
        /** bit n = address n+1 is in the pit lane */
        pitMask: number;
        display: number;
        /** the two extra characters of the 18-character status as a byte (meaning unknown), null in the 16-character one */
        extra: number | null;
      }
    /** a parameter command's acknowledgement */
    | { kind: 'ack'; raw: string; command: string }
    /** (C24) the answer to the probe I */
    | { kind: 'ident'; raw: string }
    /** '#': the CU did not know the command */
    | { kind: 'unknown'; raw: string }
    /** dropped: a bad checksum, length or value (count it as a link error) */
    | { kind: 'invalid'; raw: string; reason: string };
  /** what a version string allows (protocol section 10) */
  interface CarreraVersionInfo {
    version: string;
    hardware: number;
    firmware: number;
    /** the T keys work (>= 3.31); below that Timing only reads */
    keys: boolean;
    readOnly: boolean;
    /** 3.36: events of one car between polls can come back with the same time */
    duplicateBug: boolean;
    /** J words reach the cars (hardware 8 ignores them) */
    words: boolean;
    /** the status has 18 characters (seen from 3.37) */
    longStatus: boolean;
    /** (phase 7) host throttle (C) for the smart ghost: firmware 3.38/3.39 */
    throttle: boolean;
  }
  /** a framer: bytes or notifications in, whole frames out (without the '$') */
  interface CarreraFramer {
    transport: CarreraTransport;
    /** bytes thrown away (noise, overlong pieces) */
    dropped: number;
    push(chunk: Uint8Array | string): string[];
    /** what is held back (a split BLE notification that never ended), as a frame that will not decode */
    flush(): string[];
    reset(): void;
  }
  /** what the tracker makes of the frames (renderer/carreraprotocol.ts EventTracker) */
  type CarreraEvent =
    | {
        type: 'crossing';
        address: number;
        /** 'driver' (1-6), 'ghost' (7) or 'pace' (8) */
        car: 'driver' | 'ghost' | 'pace';
        /** 1 = finish line, 2/3 = Check Lanes */
        sector: number;
        /** CU milliseconds in this epoch (a 32-bit wrap unrolled) */
        cuMs: number;
        epoch: number;
        hostMs: number;
        /** finish line: the lap time from the CU clock; null for the car's first crossing in an epoch */
        lapMs: number | null;
        /** Check Lane: the time since the car's last crossing of any sensor in this epoch */
        splitMs: number | null;
        /** the car's previous crossing was in an earlier epoch: the lap spans a clock reset, so its time is unknown */
        spansEpoch: boolean;
        /** the lap is much longer than the car's usual: a lap was probably lost (ring overwrite, a missed sensor) */
        suspect: boolean;
        /** (suspect) the car's usual lap it is measured against */
        usualMs?: number;
      }
    | { type: 'duplicate'; address: number; time: number; sector: number }
    | { type: 'out-of-order'; address: number; time: number; sector: number }
    | { type: 'epoch'; epoch: number; reason: 'clock' | 'start' | 'reset' }
    /** 8 timer records in a row without a status: the CU's ring was full, so older events may have been overwritten */
    | { type: 'ring-full'; hostMs: number }
    | { type: 'start-light'; from: number | null; to: number }
    /** the lights went out (phase 7, C8): the race starts */
    | { type: 'go' }
    /** (C9) hardware 8's short-circuit protection: on at start light 10/11, off when it leaves them */
    | { type: 'short'; on: boolean; phase: number }
    /** (EEPROM saves, carreralink.ts) a saving programming word was answered: the CU saves 1.5 s, its pace car went in */
    | { type: 'save'; address: number; setting: CarreraSetting }
    /** start light 8/9; the CU does not say which car */
    | { type: 'false-start' }
    | { type: 'pit'; address: number; inPit: boolean }
    | { type: 'fuel'; fuel: number[] }
    | { type: 'mode'; mode: number; fuelMode: boolean; realFuel: boolean; pitLane: boolean; lapCounter: boolean; display: number }
    | { type: 'version'; info: CarreraVersionInfo }
    | { type: 'unknown-command' }
    | { type: 'link-error'; reason: string; raw: string };
  /** what the fake CU did with the J words it was sent: the programming per car address (1-6) and what the position tower shows */
  interface CarreraSimTower {
    /** the position shown per car address (1-8) */
    positions: Record<number, number>;
    /** the leader's lap shown (null: cleared or never set); the high nibble waits for the low one */
    lap: number | null;
    /** the car addresses (1-8) whose "finished" light blinks */
    finished: number[];
  }
  /** a car of the fake CU: its address (1-8), its lap and how much it varies (ms) */
  interface CarreraSimCar {
    address: number;
    lapMs: number;
    noise: number;
    /** (phase 7) false: no controller is plugged in for this address: it drives only under host throttle (C) */
    controller?: boolean;
  }
}
