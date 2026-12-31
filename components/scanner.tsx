"use client";

import { Camera, CameraOff, Keyboard } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./ui";

type Find = (source: HTMLVideoElement) => Promise<string | undefined>;
type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
/** Android phones can read barcodes by themselves. Everywhere else a small program from this server does it. */
async function finder(): Promise<Find> {
  const Native = (globalThis as { BarcodeDetector?: { new (options: object): Detector; getSupportedFormats: () => Promise<string[]> } }).BarcodeDetector, wanted = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"];
  if (Native && (await Native.getSupportedFormats().catch((): string[] => [])).includes("code_128")) { const reader = new Native({ formats: wanted }); return async (video) => (await reader.detect(video))[0]?.rawValue; }
  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  prepareZXingModule({ overrides: { locateFile: () => "/zxing_reader.wasm" } });
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => { const scale = Math.min(1, 1000 / video.videoWidth); canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale); pen.drawImage(video, 0, 0, canvas.width, canvas.height); return (await readBarcodes(pen.getImageData(0, 0, canvas.width, canvas.height), { formats: ["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "Code39"], tryHarder: true, maxNumberOfSymbols: 1 }))[0]?.text; };
}
let sound: AudioContext | undefined;
/** High for right, low and long for wrong, so nobody has to look at the screen. */
export function beep(isRight: boolean) {
  try { sound ??= new AudioContext(); const tone = sound.createOscillator(), loud = sound.createGain(); tone.frequency.value = isRight ? 1150 : 190; tone.type = isRight ? "sine" : "square"; loud.gain.value = isRight ? 0.12 : 0.07; tone.connect(loud).connect(sound.destination); tone.start(); tone.stop(sound.currentTime + (isRight ? 0.09 : 0.4)); } catch { /* A phone without sound still shows it. */ }
  if ("vibrate" in navigator) navigator.vibrate(isRight ? 40 : [90, 60, 90]);
}
/** The camera, and a field for hand scanners, which type like a keyboard. */
export function Scanner({ onCode, busy }: { onCode: (code: string) => void; busy?: boolean }) {
  const video = useRef<HTMLVideoElement>(null), send = useRef(onCode), last = useRef({ code: "", at: 0 }), [isOn, setOn] = useState(false), [trouble, setTrouble] = useState<string>(), [text, setText] = useState("");
  useEffect(() => { send.current = onCode; });
  const seen = useCallback((code: string) => { const now = Date.now(); /* The same code stays in the picture for a while. It counts again after it was gone, or after two seconds. */ if (code === last.current.code && now - last.current.at < 2000) return; last.current = { code, at: now }; send.current(code); }, []);
  useEffect(() => {
    if (!isOn) return;
    let stream: MediaStream | undefined, isOver = false, timer = 0;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
        const element = video.current; if (isOver || !element) { stream.getTracks().forEach((track) => track.stop()); return; }
        element.srcObject = stream; await element.play(); const find = await finder();
        const look = async () => { if (isOver) return; if (element.videoWidth > 0) { const code = await find(element).catch(() => undefined); if (code && !isOver) seen(code); else if (!code && Date.now() - last.current.at > 700) last.current.code = ""; } timer = window.setTimeout(() => void look(), 140); };
        void look();
      } catch (error) { if (!isOver) { setTrouble(error instanceof DOMException && error.name === "NotAllowedError" ? "The browser doesn’t allow the camera. Allow it beside the address of the page, or type the number." : "There is no camera here. Type the number, or use a hand scanner."); setOn(false); } }
    })();
    return () => { isOver = true; clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, [isOn, seen]);
  return <div className="overflow-hidden rounded-lg bg-ink text-white shadow-card">
    <div className="relative grid aspect-[4/3] max-h-[46vh] w-full place-items-center">{isOn ? <><video ref={video} muted playsInline aria-label="Picture of the camera" className="absolute inset-0 size-full object-cover" /><span aria-hidden className="absolute h-28 w-[78%] rounded-md border-3 border-sun"><span className="absolute inset-x-2 top-1/2 h-0.5 animate-[scan_2.2s_infinite] bg-sun" /></span><Button small className="absolute right-3 bottom-3" onClick={() => setOn(false)}><CameraOff size={16} aria-hidden />Off</Button></> : <div className="grid justify-items-center gap-4 p-6 text-center"><Button look="sun" className="min-h-13 px-6 text-lg" onClick={() => { setTrouble(undefined); setOn(true); }}><Camera size={22} aria-hidden />Use the camera</Button>{trouble ? <p role="alert" className="max-w-xs">{trouble}</p> : <p className="max-w-xs text-sm text-[#c9caea]">The picture stays on this device.</p>}</div>}</div>
    <form className="flex items-center gap-2 border-t border-white/20 p-3" onSubmit={(event) => { event.preventDefault(); const code = text.trim(); setText(""); if (code) onCode(code); }}><Keyboard size={20} className="shrink-0" aria-hidden /><input aria-label="Barcode, SKU or order number" value={text} onChange={(event) => setText(event.target.value)} placeholder="Barcode, SKU or order number" autoComplete="off" autoCapitalize="characters" className="field num min-w-0" /><Button type="submit" look="sun" disabled={busy}>Enter</Button></form>
  </div>;
}
