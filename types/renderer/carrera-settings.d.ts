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
    };
  }
  interface DeviceBinding {
    /** the device runs the start lights (the Carrera Control Unit): the race's countdown shows its lights with show(n) (0-5; false: the countdown
     * is over) and starts the race with go() at the device's GO, instead of running its own timed lights */
    startLights?(show: (n: number) => boolean, go: () => void): void;
  }
}
