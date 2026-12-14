// SlotForge Grid: controller pairing (renderer/pairing.ts). Which controller (oXigen controller ID) or car address (Carrera) drives the car in
// each slot of the grid, kept per device in the setting controllerPairings, and what a device tells the pairing about the controllers it sees.
declare namespace SF {
  /** how a device's addresses are paired (DeviceDef.pairing) */
  interface DevicePairing {
    /** the lowest and highest address that can be paired (oXigen 1-39, Carrera 1-8) */
    min: number;
    max: number;
    /** the addresses that drive cars by default: slot n gets address n + 1 up to this one (oXigen 39, Carrera 6) */
    drivers: number;
    /** the word before the number: 'Controller' (oXigen), 'Address' (Carrera) */
    word: string;
    /** names of special addresses (Carrera: 7 ghost car, 8 pace car) */
    names?: Record<number, string>;
    /** true: a press of a controller button pairs it (oXigen); else a car driven over the line does (Carrera) */
    press: boolean;
  }
  /** one controller or car a device has seen (DeviceDef.controllers) */
  interface DeviceController {
    address: number;
    /** it was heard from lately (oXigen: within 15 s; Carrera: it crossed the line since the connection) */
    online: boolean;
    /** performance.now() of the last record or crossing (null: never) */
    lastSeenAt: number | null;
    /** (Carrera) performance.now() of its first crossing since the connection */
    firstSeenAt?: number | null;
    batteryLow?: boolean;
    laps?: number | null;
    lastLapMs?: number | null;
    inPit?: boolean;
    /** (oXigen) the car is in the slot (the record's "car on track" bit) */
    onTrack?: boolean;
    /** Carrera: the fuel 0-15, when the Control Unit's fuel mode is on */
    fuel?: number | null;
    firmware?: string;
  }
  interface DeviceDef {
    /** the device pairs controllers or car addresses with the slots of the grid */
    pairing?: DevicePairing;
    /** every controller or car it has seen since the connection */
    controllers?(): DeviceController[];
    /** cb(address) when a controller button is pressed or a car crosses the line: for pairing. Gives a function that stops it */
    onPress?(cb: (address: number) => void): () => void;
    /** (oXigen, Home "On the track") cb(address) when a button of a controller is pressed (the round button, an arrow, the track call): its
     * card lights up. Gives a function that stops it */
    onButton?(cb: (address: number) => void): () => void;
    /** a virtual device only: press a button of controller address (or drive that car over the line); false when it cannot */
    simPress?(address: number): boolean;
    /** the firmware it reported ('' when unknown) and whether it is the virtual one */
    info?(): { version: string; virtual: boolean };
  }
  /** the setting controllerPairings: per device id, slot (0-based, as text) → address */
  type ControllerPairings = Record<string, Record<string, number>>;
  interface Settings {
    /** (SlotForge Grid) which controller drives the car in each slot of the grid, per device (renderer/pairing.ts) */
    controllerPairings?: ControllerPairings;
  }
  /** the pairing of one slot as Home shows it */
  interface PairingRow {
    slot: number;
    /** the address that drives it (null: none) */
    address: number | null;
    /** paired by hand, the default (slot n = address n + 1), or none */
    source: 'paired' | 'default' | 'none';
    /** the other slots with the same address */
    dup: number[];
    /** the device is connected and has not seen this address */
    unseen: boolean;
  }
  /** what the Home cards "Controllers & batteries" and "Dongle / Control Unit" show */
  interface DigitalStatus {
    /** the device in use ('' when the timing hardware is not a digital device) */
    id: string;
    name: string;
    connected: boolean;
    virtual: boolean;
    /** the firmware, when the device says it */
    version: string;
    word: string;
    /** performance.now() when it was read (how long ago a controller was seen) */
    at: number;
    controllers: (DeviceController & { label: string; paired: string })[];
  }
  interface HomeCardData {
    /** (SlotForge Grid) the cards Controllers & batteries, and Dongle / Control Unit */
    digital?: DigitalStatus;
  }
}
