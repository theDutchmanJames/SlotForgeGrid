// SlotForge Grid: the Scalextric Pro (ARC Pro) powerbase over Bluetooth LE (renderer/arcprotocol.ts, arclaps.ts, arclink.ts, arcble.ts, arcsim.ts,
// arcrace.ts, arcui.ts): the frames, what the powerbase reports, the laps rebuilt from it, and the settings of its device page.
declare namespace SF {
  /** Command byte 0. 5 (a firmware update of the track CPU) is not one of them: it cannot be built */
  type ArcState = 0 | 1 | 2 | 3 | 4;
  /** one car of a Command frame */
  interface ArcCarCommand {
    /** 0..63; with appDriven the speed the app drives the car at */
    power: number;
    /** the app drives the car (ghost, pace car), its controller is ignored */
    appDriven: boolean;
    /** controller rumble 0..255 */
    rumble: number;
    kers: boolean;
  }
  interface ArcCommandFrame {
    state: ArcState;
    /** exactly 6, car 1 first */
    cars: readonly ArcCarCommand[];
  }
  interface ArcControllerInput {
    /** trigger 0..63 */
    level: number;
    brake: boolean;
    laneChange: boolean;
    doubleTap: boolean;
  }
  /** Throttle (0x3B09), every 300 ms */
  interface ArcThrottlePacket {
    sequence: number;
    cars: ArcControllerInput[];
    /** the base clock, 10 ms ticks */
    timestampTicks: number;
    digital: boolean;
    picVersion: number;
    baseVersion: number;
    /** controller firmware per car; null = no controller switched on (0xFF) */
    controllerVersions: (number | null)[];
  }
  /** Slot (0x3B0B), one car per packet, round-robin */
  interface ArcSlotPacket {
    sequence: number;
    /** 1..6 */
    car: number;
    /** the latest start/finish crossing per lane, 10 ms ticks, 0 = none */
    finishTicks: [number, number];
    /** the latest crossing of the second sensor per lane */
    sensor2Ticks: [number, number];
  }
  /** Track (0x3B0C) */
  interface ArcTrackPacket {
    sequence: number;
    /** per lane: 0 normal, 1 too much current, 2 too low voltage */
    status: [number, number];
    faultTicks: number;
    /** the base has cut the power itself */
    fault: boolean;
  }
  /** Device Information (0x180A) and the advertised name */
  interface ArcDeviceInfo {
    name: string;
    model: string;
    firmware: string;
    hardware: string;
    software: string;
    manufacturer: string;
  }
  type ArcLapFlag = 'possibleMissedLap' | 'acrossLinkGap';
  /** what the lap tracker makes of the Slot packets (arclaps.ts) */
  type ArcLapEvent =
    | {
        type: 'lap';
        car: number;
        lap: number;
        lapTicks: number;
        atTicks: number;
        lane: 1 | 2;
        flags: ArcLapFlag[];
        /** the car's best clean lap before this one (null: none yet) */
        bestTicks: number | null;
        /** the first lap from green (a zeroed start): it starts where the car stood on the grid */
        first?: boolean;
      }
    | { type: 'firstCrossing'; car: number; atTicks: number; lane: 1 | 2 }
    | { type: 'ignoredShortLap'; car: number; lapTicks: number; atTicks: number }
    | { type: 'clockReset'; car: number; atTicks: number }
    | { type: 'sensor2'; car: number; atTicks: number; lane: 1 | 2; afterFinishTicks: number | null }
    | { type: 'speedTrap'; car: number; metresPerSecond: number; atTicks: number }
    | { type: 'pitStopStart'; car: number; sinceTicks: number }
    | { type: 'pitStopEnd'; car: number; durationTicks: number; atTicks: number }
    /** (pit zone) the car rolled slowly from the line to the second sensor, without a stop: a drive-through */
    | { type: 'zonePass'; car: number; sinceTicks: number; atTicks: number }
    /** (pit lane around the powerbase) the car passed the second sensor without the line: a lap through the pit lane */
    | { type: 'pitLap'; car: number; lap: number; lapTicks: number; atTicks: number };
  interface ArcLapTrackerOptions {
    /** crossings closer than this are ignored (ms). Default 2000 */
    minLapMs?: number;
    /** a lap longer than this × the car's best clean lap is flagged. Default 1.8 */
    suspectFactor?: number;
    sensorOrder?: 'finishFirst' | 'sensor2First';
    /** metres between the two sensors (the speed trap); null: unknown */
    sensorDistanceM?: number | null;
    /** a car stopped between the two sensors longer than this (ms) is in the pits. Default 3000 */
    pitStopMs?: number;
    /** (pit zone) a car that takes at least this long from the line to the second sensor drove through the pits (ms). Default 1000 */
    zonePassMs?: number;
    /** the device page's pit lane: 'zone' (after the line), 'around' (the pit lane bypasses the powerbase: a pass of the second sensor alone
     * is a lap), 'none' */
    pit?: ArcPitMode;
  }
  type ArcPitMode = 'zone' | 'around' | 'none';
  /** the link's own clock (tests give a virtual one) */
  interface ArcClock {
    now(): number;
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  }
  interface ArcNotificationHandlers {
    throttle(data: DataView): void;
    slot(data: DataView): void;
    track(data: DataView): void;
  }
  /** how the link reaches a powerbase: Web Bluetooth (arcble.ts) or the virtual one (arcsim.ts) */
  interface ArcTransport {
    /** connects (the person picks the powerbase when needed) and reads Device Information */
    connect(): Promise<ArcDeviceInfo>;
    /** the powerbase chosen before, again */
    reconnect(): Promise<ArcDeviceInfo>;
    startNotifications(handlers: ArcNotificationHandlers): Promise<void>;
    writeCommand(frame: Uint8Array): Promise<void>;
    writeCarId(frame: Uint8Array): Promise<void>;
    /** one block of the throttle curve of car n (1..6) (arcprotocol.ts encodeCurve) */
    writeCurve(n: number, block: Uint8Array): Promise<void>;
    disconnect(): Promise<void>;
    onDisconnect(listener: () => void): void;
    /** reconnecting by itself is allowed (Electron: yes) */
    readonly canAutoReconnect: boolean;
    /** the virtual powerbase */
    readonly virtual?: boolean;
  }
  type ArcPhase = 'disconnected' | 'connecting' | 'idle' | 'countdown' | 'racing' | 'paused' | 'offline' | 'fault';
  /** what the link says (arclink.ts on) */
  type ArcEvent =
    | { type: 'phase'; phase: ArcPhase }
    | { type: 'connected'; info: ArcDeviceInfo }
    | { type: 'throttle'; packet: ArcThrottlePacket }
    | { type: 'lapEvent'; event: ArcLapEvent }
    | { type: 'jumpStart'; car: number; level: number }
    | { type: 'trackFault'; packet: ArcTrackPacket }
    | { type: 'linkUnstable' }
    | { type: 'linkSteady' }
    | { type: 'linkLost'; raceWasLive: boolean }
    | { type: 'reconnecting' }
    | { type: 'reconnected'; raceWasLive: boolean }
    | { type: 'writeError'; error: unknown }
    /** the throttle curves were written, or could not be (arclink.ts curves) */
    | { type: 'curves'; state: ArcCurves['state'] }
    | { type: 'error'; error: unknown };
  /** the throttle curves of the six car IDs: what Grid did with them since it connected */
  interface ArcCurves {
    /** 'left': not written (switched off), 'writing', 'done', 'waiting': a race began first, the rest is written after it, 'failed' */
    state: 'left' | 'writing' | 'waiting' | 'done' | 'failed';
    /** when the last whole set was written (Date.now()), null: never by this Grid */
    at: number | null;
    error: string;
  }
  /** why connecting was refused */
  type ArcRefusal = 'unsupportedModel' | 'analogueMode' | 'noData';
  interface Settings {
    /** (Home "On the track", ontrack.ts, ARC Pro) who drove each car ID (1-6) last time, with which car and driver level; prepared: a card made
     * for a car ID before its controller was switched on */
    arcCars?: Record<string, { driverId?: string; carId?: string; level?: string; prepared?: boolean }>;
    /** the Scalextric Pro (ARC Pro) device page (arcui.ts) */
    arcOptions?: {
      /** the pit lane: a zone after the line (the default), a pit lane around the powerbase, none */
      pit?: ArcPitMode;
      /** Grid writes a straight throttle curve to every car ID when it connects (missing: it does) */
      curves?: boolean;
      /** when it last wrote them (Date.now()) */
      curvesAt?: number;
    };
  }
}
