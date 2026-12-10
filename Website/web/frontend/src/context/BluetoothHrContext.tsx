import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { hrZone } from "../core/program";

export interface HrSample {
  t: number;
  bpm: number;
}

export interface BluetoothHrState {
  supported: boolean;
  connected: boolean;
  connecting: boolean;
  deviceName: string | null;
  bpm: number | null;
  zone: 1 | 2 | 3 | 4 | 5 | null;
  maxHr: number;
  restingHr: number;
  recoveryRestEnabled: boolean;
  error: string | null;
  samples: HrSample[];
  setMaxHr: (v: number) => void;
  setRestingHr: (v: number) => void;
  setRecoveryRestEnabled: (v: boolean) => void;
  connect: () => Promise<void>;
  disconnect: () => void;
  resetSetStats: () => void;
  getSetHrSummary: () => { avg_hr: number; peak_hr: number } | null;
}

const BluetoothHrContext = createContext<BluetoothHrState | null>(null);

export function parseHeartRateMeasurement(view: DataView): number {
  const flags = view.getUint8(0);
  const is16Bit = (flags & 0x01) !== 0;
  return is16Bit ? view.getUint16(1, true) : view.getUint8(1);
}

export function BluetoothHrProvider({ children }: { children: React.ReactNode }) {
  const supported =
    typeof navigator !== "undefined" &&
    "bluetooth" in navigator &&
    typeof (navigator as unknown as { bluetooth?: unknown }).bluetooth === "object";

  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [maxHr, setMaxHr] = useState<number>(190);
  const [restingHr, setRestingHr] = useState<number>(60);
  const [recoveryRestEnabled, setRecoveryRestEnabled] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [samples, setSamples] = useState<HrSample[]>([]);

  const deviceRef = useRef<{ gatt?: { connected?: boolean; disconnect?: () => void } } | null>(null);
  const setBpmsRef = useRef<number[]>([]);

  const disconnect = useCallback(() => {
    try {
      deviceRef.current?.gatt?.disconnect?.();
    } catch {
      // ignore
    }
    deviceRef.current = null;
    setConnected(false);
    setDeviceName(null);
    setBpm(null);
  }, []);

  const connect = useCallback(async () => {
    if (!supported) {
      setError("Web Bluetooth is not supported in this browser. Use Chrome or Edge on desktop/Android over HTTPS or localhost.");
      return;
    }
    setError(null);
    setConnecting(true);
    try {
      const nav = navigator as unknown as {
        bluetooth: {
          requestDevice: (opts: { filters: Array<{ services: number[] }> }) => Promise<{
            name?: string;
            addEventListener: (ev: string, fn: () => void) => void;
            gatt?: {
              connect: () => Promise<{
                getPrimaryService: (id: number) => Promise<{
                  getCharacteristic: (id: number) => Promise<{
                    startNotifications: () => Promise<void>;
                    addEventListener: (
                      ev: string,
                      fn: (e: { target: { value: DataView } }) => void,
                    ) => void;
                  }>;
                }>;
              }>;
              connected?: boolean;
              disconnect?: () => void;
            };
          }>;
        };
      };
      const device = await nav.bluetooth.requestDevice({
        filters: [{ services: [0x180d] }],
      });
      deviceRef.current = device;
      device.addEventListener("gattserverdisconnected", () => {
        setConnected(false);
        setBpm(null);
      });
      const server = await device.gatt?.connect();
      if (!server) throw new Error("GATT server unavailable");
      const service = await server.getPrimaryService(0x180d);
      const char = await service.getCharacteristic(0x2a37);
      await char.startNotifications();
      char.addEventListener("characteristicvaluechanged", (event) => {
        const value = event.target?.value;
        if (!value) return;
        const nextBpm = parseHeartRateMeasurement(value);
        setBpm(nextBpm);
        setBpmsRef.current.push(nextBpm);
        setSamples((prev) => [...prev.slice(-119), { t: Date.now(), bpm: nextBpm }]);
      });
      setDeviceName(device.name || "Heart rate monitor");
      setConnected(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes("cancel")) {
        setError(msg);
      }
    } finally {
      setConnecting(false);
    }
  }, [supported]);

  const resetSetStats = useCallback(() => {
    setBpmsRef.current = bpm !== null ? [bpm] : [];
  }, [bpm]);

  const getSetHrSummary = useCallback(() => {
    const arr = setBpmsRef.current;
    if (arr.length === 0) return null;
    const avg = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    const peak = Math.max(...arr);
    return { avg_hr: avg, peak_hr: peak };
  }, []);

  const zone = bpm !== null ? hrZone(bpm, maxHr) : null;

  return (
    <BluetoothHrContext.Provider
      value={{
        supported,
        connected,
        connecting,
        deviceName,
        bpm,
        zone,
        maxHr,
        restingHr,
        recoveryRestEnabled,
        error,
        samples,
        setMaxHr,
        setRestingHr,
        setRecoveryRestEnabled,
        connect,
        disconnect,
        resetSetStats,
        getSetHrSummary,
      }}
    >
      {children}
    </BluetoothHrContext.Provider>
  );
}

export function useBluetoothHr(): BluetoothHrState {
  const ctx = useContext(BluetoothHrContext);
  if (!ctx) throw new Error("useBluetoothHr must be used within BluetoothHrProvider");
  return ctx;
}
