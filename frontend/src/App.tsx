import { useCallback, useEffect, useState } from "react";
import { BatchPage } from "./components/BatchPage";
import { RegisterBatchPage } from "./components/RegisterBatchPage";
import { ActivityPage } from "./components/ActivityPage";
import { AppShell } from "./components/AppShell";
import { BatchesPage } from "./components/BatchesPage";
import { DashboardPage } from "./components/DashboardPage";
import { DispensePage } from "./components/DispensePage";
import { RecallsPage } from "./components/RecallsPage";
import { SystemPage } from "./components/SystemPage";
import { TransfersPage } from "./components/TransfersPage";
import { UsersPage } from "./components/UsersPage";
import { SerialsPage } from "./components/SerialsPage";
import { CtaBand, Footer } from "./components/Footer";
import { Hero } from "./components/Hero";
import { HowItWorks } from "./components/HowItWorks";
import { ConnectModal, ScanModal } from "./components/Modals";
import { Nav } from "./components/Nav";
import { Roles } from "./components/Roles";
import { VerifySection } from "./components/VerifySection";
import { WhyBlockchain } from "./components/WhyBlockchain";
import { identityOf } from "./lib/identity";
import { parseScannedCode, type ScannedCode } from "./lib/batch";
import { matchRoute, navigate, usePath } from "./lib/router";
import { useWallet } from "./lib/wallet";

export default function App() {
  const wallet = useWallet();
  const path = usePath();
  const route = matchRoute(path);
  const identity = identityOf(wallet);
  const connect = () => setConnectOpen(true);
  const props = { wallet, onConnect: connect, identity };
  const [connectOpen, setConnectOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanned, setScanned] = useState<ScannedCode>();

  // A box QR opens /verify?b=<batchId>&s=<serial>: verify straight away.
  useEffect(() => {
    if (window.location.search.includes("b=")) {
      const code = parseScannedCode(window.location.href);
      if (code) {
        history.scrollRestoration = "manual"; // land on the result, not where the page was last time
        setScanned(code);
      }
    }
  }, []);

  // Opening the site directly on /#section: scroll once the page is rendered.
  useEffect(() => {
    if (window.location.hash) setTimeout(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView(), 30);
  }, []);

  const onScanResult = useCallback((code: ScannedCode) => {
    setScanOpen(false);
    if (route.name !== "home") navigate("/#verify");
    setScanned({ ...code });
  }, [route.name]);

  return (
    <>
      <a href="#verify" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
        Skip to verification
      </a>
      <Nav onConnect={connect} identity={identity} wallet={wallet} />
      {route.name === "batch" ? (
        <BatchPage batchId={route.batchId} viewer={identity.ready ? identity : undefined} />
      ) : route.name === "home" ? (
        <main>
          <Hero onScan={() => setScanOpen(true)} />
          <VerifySection scanned={scanned} onScan={() => setScanOpen(true)} />
          <HowItWorks />
          <WhyBlockchain />
          <Roles />
          <CtaBand onScan={() => setScanOpen(true)} onConnect={connect} />
        </main>
      ) : (
        <AppShell identity={identity}>
          {route.name === "serials" ? (
            <SerialsPage key={route.batchId} batchId={route.batchId} wallet={wallet} onConnect={connect} />
          ) : route.name === "register" ? (
            <RegisterBatchPage wallet={wallet} onConnect={connect} />
          ) : route.name === "recalls" ? (
            <RecallsPage {...props} />
          ) : route.name === "transfers" ? (
            <TransfersPage {...props} />
          ) : route.name === "dispense" ? (
            <DispensePage {...props} />
          ) : route.name === "batches" ? (
            <BatchesPage {...props} />
          ) : route.name === "users" ? (
            <UsersPage wallet={wallet} onConnect={connect} me={identity.address} />
          ) : route.name === "system" ? (
            <SystemPage wallet={wallet} onConnect={connect} />
          ) : route.name === "activity" ? (
            <ActivityPage {...props} />
          ) : (
            <DashboardPage {...props} />
          )}
        </AppShell>
      )}
      <Footer />
      <ConnectModal open={connectOpen} onClose={() => setConnectOpen(false)} wallet={wallet} />
      <ScanModal open={scanOpen} onClose={() => setScanOpen(false)} onResult={onScanResult} />
    </>
  );
}
