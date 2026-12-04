import { AlertTriangle, ArrowRight, Camera, Check, ExternalLink, Loader2, Wallet, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { parseScannedCode, type ScannedCode } from "../lib/batch";
import { deployed, networkName } from "../lib/chain";
import { Link, REGISTER_PATH } from "../lib/router";
import type { useWallet } from "../lib/wallet";
import { Address, Button } from "./ui";

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm animate-fade-up [animation-duration:.2s]" onClick={onClose} />
      <div className="relative w-full max-w-md animate-fade-up rounded-t-3xl bg-white p-6 shadow-2xl [animation-duration:.3s] sm:rounded-3xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 rounded-full p-2 text-muted hover:bg-ink/5 hover:text-ink">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConnectModal({ open, onClose, wallet }: { open: boolean; onClose: () => void; wallet: ReturnType<typeof useWallet> }) {
  const { state, hasWallet, connect, switchNetwork, targetChainId, disconnect } = wallet;
  const wrongNetwork = state.status === "connected" && state.chainId !== targetChainId;

  return (
    <Dialog open={open} onClose={onClose} title="Connect wallet">
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        For manufacturers, distributors, pharmacies and the regulator. There is no username or password: your wallet is your identity. Patients do not need one.
      </p>

      {state.status !== "connected" ? (
        <div className="mt-6 space-y-3">
          {hasWallet ? (
            <Button size="lg" className="w-full" onClick={connect} disabled={state.status === "connecting"}>
              {state.status === "connecting" ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
              {state.status === "connecting" ? "Waiting for MetaMask…" : "Connect with MetaMask"}
            </Button>
          ) : (
            <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line font-medium hover:bg-canvas">
              <Wallet className="size-4" /> Install MetaMask <ExternalLink className="size-4 text-faint" />
            </a>
          )}
          {state.error && <p className="text-[14px] text-bad">{state.error}</p>}
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl border border-line bg-canvas p-4">
            <p className="text-[13px] text-faint">Connected</p>
            <Address address={state.address!} className="mt-1 text-[15px]" />
          </div>

          {wrongNetwork ? (
            <div className="rounded-2xl bg-warn-bg p-4 text-[14px]">
              <p className="flex items-center gap-2 font-medium text-warn">
                <AlertTriangle className="size-4" /> Please switch to {networkName(targetChainId)}
              </p>
              <Button size="sm" className="mt-3" onClick={switchNetwork}>
                Switch network <ArrowRight className="size-4" />
              </Button>
            </div>
          ) : !deployed ? (
            <p className="rounded-2xl bg-mint p-4 text-[14px] text-ink-soft">Your roles will appear here once the contracts are deployed to {networkName(targetChainId)}.</p>
          ) : state.roles?.length ? (
            <div className="rounded-2xl bg-ok-bg p-4">
              <p className="text-[13px] text-ok">Your roles</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {state.roles.map((r) => (
                  <span key={r} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[13px] font-medium capitalize">
                    <Check className="size-3.5 text-ok" /> {r.toLowerCase()}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="rounded-2xl bg-none-bg p-4 text-[14px] text-ink-soft">
              This wallet has no role. You can still verify medicines. Ask the regulator to register your organisation.
            </p>
          )}

          <button onClick={disconnect} className="text-[14px] text-muted underline-offset-4 hover:text-ink hover:underline">
            Disconnect
          </button>
        </div>
      )}

      {(!deployed || state.roles?.includes("MANUFACTURER")) && (
        <Link
          href={REGISTER_PATH}
          onClick={onClose}
          className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3.5 transition-colors hover:border-leaf hover:bg-canvas"
        >
          <span>
            <span className="block text-[15px] font-medium">{deployed ? "Register a batch" : "Try the manufacturer workspace"}</span>
            <span className="block text-[13px] text-muted">{deployed ? "Manufacturer workspace" : "Demo mode, no wallet needed"}</span>
          </span>
          <ArrowRight className="size-4 text-faint" />
        </Link>
      )}

      <p className="mt-6 border-t border-line pt-4 font-mono text-[12px] text-faint">
        Network · {networkName(targetChainId)} · {targetChainId}
      </p>
    </Dialog>
  );
}


interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

export function ScanModal({ open, onClose, onResult }: { open: boolean; onClose: () => void; onResult: (c: ScannedCode) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "unsupported" | "denied">("off");
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<string>();
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (!open) {
      setCamera("off");
      setPasted("");
      setError(undefined);
    }
  }, [open]);

  useEffect(() => {
    if (camera !== "starting") return;
    let stream: MediaStream | undefined;
    let raf = 0;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCamera("on");
        const Detector = (window as unknown as { BarcodeDetector: new (o: object) => BarcodeDetectorLike }).BarcodeDetector;
        const detector = new Detector({ formats: ["qr_code"] });
        const tick = async () => {
          if (stopped || !videoRef.current) return;
          const codes = await detector.detect(videoRef.current).catch(() => []);
          const parsed = codes.map((c) => parseScannedCode(c.rawValue)).find(Boolean);
          if (parsed) return onResult(parsed);
          raf = requestAnimationFrame(() => void tick());
        };
        void tick();
      } catch {
        setCamera("denied");
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera, onResult]);

  return (
    <Dialog open={open} onClose={onClose} title="Scan the box QR">
      <div className="relative mt-5 aspect-square overflow-hidden rounded-2xl bg-ink">
        <video ref={videoRef} className={`size-full object-cover ${camera === "on" ? "" : "hidden"}`} muted playsInline />
        {camera !== "on" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
            <Camera className="size-8 text-lime" />
            <p className="mt-3 text-[15px] font-medium">
              {camera === "denied" ? "Camera access was blocked" : supported ? "Point the camera at the QR on the box" : "Camera scanning is not supported in this browser"}
            </p>
            <p className="mt-1 text-[13px] text-white/60">{supported ? "Nothing is recorded or sent anywhere." : "Paste the QR link below instead."}</p>
            {supported && camera !== "denied" && (
              <Button variant="lime" size="sm" className="mt-5" onClick={() => setCamera("starting")} disabled={camera === "starting"}>
                {camera === "starting" ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />} Start camera
              </Button>
            )}
          </div>
        )}
        {camera === "on" && (
          <div className="pointer-events-none absolute inset-[14%] rounded-2xl border-2 border-lime/80 shadow-[0_0_0_999px_rgba(11,31,21,.45)]" />
        )}
      </div>

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = parseScannedCode(pasted);
          if (parsed) onResult(parsed);
          else setError("That does not look like a PharmaChain QR code.");
        }}
      >
        <label className="block text-[14px] font-medium" htmlFor="qr-paste">
          Or paste the QR content
        </label>
        <div className="mt-1.5 flex gap-2">
          <input id="qr-paste" className="field font-mono text-[13px]" placeholder="/verify?b=0x…&s=…" value={pasted} onChange={(e) => setPasted(e.target.value)} spellCheck={false} />
          <Button type="submit" className="shrink-0">
            Check
          </Button>
        </div>
        {error && <p className="mt-2 text-[13.5px] text-bad">{error}</p>}
      </form>
    </Dialog>
  );
}
