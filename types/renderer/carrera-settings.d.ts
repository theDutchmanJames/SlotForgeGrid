// SlotForge Digital, phase 3 (Carrera): the settings of the Carrera Control Unit (renderer/carreraui.ts), and the start-light hook a device may
// give a race (renderer/carrerarace.ts; race.ts runLights calls it).
declare namespace SF {
  interface Settings {
    /** the USB serial adapter of the Control Unit (the PC-Unit 30349: FTDI 0403:6001), remembered so it connects by itself */
    cuDevice?: { vid: number; pid?: number };
    cuOptions?: {
      /** (phase 7) how the computer reaches the Control Unit: the PC-Unit cable (the default, recommended) or AppConnect over Bluetooth */
      link?: 'cable' | 'ble';
      /** whose fuel a race uses: the Control Unit's fuel mode, or SlotForge's own fuel system (never both) */
      fuelSource?: 'cu' | 'slotforge';
      /** the race's positions and the leader's lap go to the Position Tower 30357 and the lap display (J words 6, 17/18). Default: on */
      tower?: boolean;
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
    /** true: a restart after a red flag must not run the device's start lights (the Carrera Control Unit with its own fuel: START refills every
     * tank and resets the clock and the pit flags), so the race counts down itself and the device releases the pace car at its GO */
    softRestart?(): boolean;
  }
}
