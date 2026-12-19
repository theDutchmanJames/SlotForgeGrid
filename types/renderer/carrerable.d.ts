// SlotForge Grid, phase 7 (Carrera): the parts of Web Bluetooth that renderer/carrerable.ts (and the ARC Pro's arcble.ts) uses (the DOM types have no Web Bluetooth),
// so the AppConnect 30369 link and its fake (over the virtual Control Unit) are typed alike.
interface Navigator {
  bluetooth?: any; // any: third-party typings (Web Bluetooth is not in the DOM types; carrerable.ts reads it as SF.BleBluetooth)
}
declare namespace SF {
  /** how the computer reaches the Control Unit: the PC-Unit cable (recommended) or AppConnect over Bluetooth LE */
  type CarreraLinkChoice = 'cable' | 'ble';
  /** a GATT characteristic (BluetoothRemoteGATTCharacteristic) */
  interface BleCharacteristic {
    uuid?: string;
    properties?: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean; read?: boolean };
    value?: DataView | null;
    writeValueWithoutResponse?(data: Uint8Array): Promise<void>;
    writeValueWithResponse?(data: Uint8Array): Promise<void>;
    writeValue?(data: Uint8Array): Promise<void>;
    readValue?(): Promise<DataView>;
    startNotifications(): Promise<unknown>;
    stopNotifications?(): Promise<unknown>;
    addEventListener(type: 'characteristicvaluechanged', f: (e: { target: BleCharacteristic | null }) => void): void;
    removeEventListener(type: 'characteristicvaluechanged', f: (e: { target: BleCharacteristic | null }) => void): void;
  }
  interface BleService {
    getCharacteristic(uuid: string): Promise<BleCharacteristic>;
  }
  interface BleServer {
    connected?: boolean;
    getPrimaryService(uuid: string): Promise<BleService>;
  }
  /** a Bluetooth device (BluetoothDevice) */
  interface BleDevice {
    id?: string;
    name?: string;
    gatt?: { connected: boolean; connect(): Promise<BleServer>; disconnect(): void };
    addEventListener(type: 'gattserverdisconnected', f: () => void): void;
    removeEventListener(type: 'gattserverdisconnected', f: () => void): void;
  }
  /** navigator.bluetooth */
  interface BleBluetooth {
    requestDevice(o: {
      filters: { name?: string; namePrefix?: string; services?: string[] }[];
      optionalServices?: string[];
    }): Promise<BleDevice>;
  }
}
