// SlotForge Grid, phase 3 (Carrera): the settings of the Carrera Control Unit (renderer/carreraui.ts), and the start-light hook a device may
// give a race (renderer/carrerarace.ts; race.ts runLights calls it).
declare namespace SF {
  interface Settings {
    /** (Home "On the track", ontrack.ts) who drove each driver address (1-6) last time, offered again; prepared: a card made for an
     * address before its car was seen, which waits for it in the next race */
    cuAddresses?: Record<string, { driverId?: string; carId?: string; prepared?: boolean }>;
    /** (Home "On the track", ontrack.ts, oXigen) who drove each controller ID (1-39) last time, with which car and driver level, offered again;
     * prepared: a card made for a controller before it was switched on, which waits for it in the next race */
    oxControllers?: Record<string, { driverId?: string; carId?: string; level?: string; prepared?: boolean }>;
    /** the USB serial adapter of the Control Unit (the PC-Unit 30349: FTDI 0403:6001), remembered so it connects by itself */
    cuDevice?: { vid: number; pid?: number };
    cuOptions?: {
      /** (phase 7) how the computer reaches the Control Unit: the PC-Unit cable (the default, recommended) or AppConnect over Bluetooth */
      link?: 'cable' | 'ble';
      /** whose fuel a race uses: the Control Unit's fuel mode, or SlotForge's own fuel system (never both) */
      fuelSource?: 'cu' | 'slotforge';
      /** the race's positions and the leader's lap go to the Position Tower 30357 and the lap display (J words 6, 17/18). Default: on */
      tower?: boolean;
      /** (C14) with the CU's fuel: fill the tanks (J6091 before START) at the first start of a race only ('new', the default) or every start */
      fill?: 'new' | 'every';
      /** what the track has, asked on the Connection card; missing: not answered yet */
      pitLane?: boolean;
      paceCar?: boolean;
      /** the first start of a race waits at all red until Go (default: on) */
      startWait?: boolean;
      /** (C19) press an empty key (T3) every 15 minutes when nothing moved, so the CU does not switch itself off (default: on) */
      keepAwake?: boolean;
      /** (C17) the speed and brake levels (1-10) the CU's keys last wrote: where SPEED and BRAKE open */
      keyLevels?: { speed?: number; brake?: number };
    };
  }
  /** car programming (carreraui.ts program): what was written to the car, what it would not take, and why nothing was sent */
  interface CarreraProgramResult {
    ok: boolean;
    /** the settings the Control Unit acknowledged, with their values */
    written: Partial<Record<CarreraSetting, number>>;
    /** the settings that were not sent or not acknowledged */
    failed: CarreraSetting[];
    /** the tank of cars 5/6 from firmware 3.36: left out */
    skipped: CarreraSetting[];
    /** why nothing was sent ('' when something was) */
    why: string;
  }
  interface DeviceBinding {
    /** the device runs the start lights (the Carrera Control Unit): the race's countdown shows its lights with show(n) (0-5; false: the countdown
     * is over) and starts the race with go() at the device's GO, instead of running its own timed lights */
    startLights?(show: (n: number) => boolean, go: () => void): void;
    /** (Carrera) START was pressed on the device: its lights run already, so the restart does not wait for a call */
    lightsRunning?(): boolean;
    /** (Carrera) the start lights wait at all red for act('go') */
    waitsGo?(): boolean;
    /** true: a restart after a red flag must not run the device's start lights; the race counts down itself. (The Carrera Control Unit no longer
     * asks for it: with SlotForge connected START neither refills the tanks nor resets its clock [FW §3.1], C14) */
    softRestart?(): boolean;
    /** (Carrera C11) the device holds every car at all red and gives them back only with its start lights: Resume and lifting a red flag run
     * the race's countdown on the device's lights first */
    resumeLights?(): boolean;
  }
}
