"use client";

import { useEffect, useRef, useState } from "react";

// Built into Chrome and the Android app's web view. Not yet in TypeScript's own list.
type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };
const detectorClass = () => (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;

export type CameraState = "off" | "starting" | "on" | "unsupported" | "denied" | "missing";

/** Reads QR codes from the back camera while `active`, and reports each one it sees. */
export function useQrCamera(active: boolean, onCode: (text: string) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>("off");
  const report = useRef(onCode);
  report.current = onCode;

  useEffect(() => {
    if (!active) {
      setState("off");
      return;
    }
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;

    async function start() {
      setState("starting");
      const Detector = detectorClass();
      const canRead =
        Detector &&
        navigator.mediaDevices &&
        (await Detector.getSupportedFormats().catch((): string[] => [])).includes("qr_code");
      if (!canRead) return setState("unsupported");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 } },
          audio: false,
        });
      } catch (e) {
        return setState((e as Error).name === "NotAllowedError" ? "denied" : "missing");
      }
      const el = video.current;
      if (stopped || !el) return stream.getTracks().forEach((t) => t.stop());
      el.srcObject = stream;
      await el.play().catch(() => {});
      setState("on");
      const detector = new Detector!({ formats: ["qr_code"] });
      const look = async () => {
        if (stopped) return;
        const [found] = el.readyState >= 2 ? await detector.detect(el).catch((): { rawValue: string }[] => []) : [];
        if (stopped) return;
        if (found?.rawValue) report.current(found.rawValue);
        timer = setTimeout(look, 150);
      };
      void look();
    }
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active]);

  return { video, state };
}
