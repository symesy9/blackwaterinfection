import { useEffect, useMemo, useState } from "react";
import HomeNav from "../../components/home/HomeNav";
import { HOME_ASSETS } from "../../lib/homeAssets";
import { BLACKWATER_OPENSEA_MINT_URL } from "../../lib/blackwaterLinks";
import { REVEAL_COLLECTION } from "./config/constants";
import ContainmentChamber from "./components/ContainmentChamber";
import LiveSubjectRecord from "./components/LiveSubjectRecord";
import LiveSupplyStats from "./components/LiveSupplyStats";
import OwnedSubjectCard from "./components/OwnedSubjectCard";
import RealWalletPanel from "./components/RealWalletPanel";
import RevealDemoControls from "./components/RevealDemoControls";
import RevealLabAnimation from "./components/RevealLabAnimation";
import RevealModeTabs from "./components/RevealModeTabs";
import RevealResultsPanel from "./components/RevealResultsPanel";
import SubjectCard from "./components/SubjectCard";
import { useRevealLiveSupply } from "./hooks/useRevealLiveSupply";
import { useRevealRealWallet } from "./hooks/useRevealRealWallet";
import { loadSoundEnabled, saveSoundEnabled } from "./lib/demoSound";
import { isLiveRevealActionAllowed, type RevealPageMode } from "./lib/revealMode";
import { leadSubjectForBatch, mockRarityLabel } from "./lib/rarity";
import { useRevealDemo } from "./hooks/useRevealDemo";

export default function RevealPageContent() {
  const demo = useRevealDemo();
  const [pageMode, setPageMode] = useState<RevealPageMode>("real");
  const [soundEnabled, setSoundEnabled] = useState(loadSoundEnabled);
  const [liveFocusTokenId, setLiveFocusTokenId] = useState<number | null>(null);

  const realWallet = useRevealRealWallet(pageMode === "real");
  const { snapshot: liveSupply, refresh: refreshSupply } = useRevealLiveSupply(
    pageMode === "real",
  );

  useEffect(() => {
    document.title =
      pageMode === "real"
        ? "Holder Terminal — Blackwater Rats (Read-Only)"
        : "Subject Declassification — Blackwater Labs (Demo)";
    document.documentElement.classList.add("rz2-page-scroll");
    document.body.classList.add("rz2-page-scroll", "bw-reveal-active");

    return () => {
      document.documentElement.classList.remove("rz2-page-scroll");
      document.body.classList.remove("rz2-page-scroll", "bw-reveal-active");
    };
  }, [pageMode]);

  useEffect(() => {
    if (pageMode !== "real") return;
    const ids = realWallet.holdings.tokenIds;
    if (ids.length === 0) {
      setLiveFocusTokenId(null);
      return;
    }
    setLiveFocusTokenId((prev) =>
      prev !== null && ids.includes(prev) ? prev : ids[0]!,
    );
  }, [pageMode, realWallet.holdings.tokenIds]);

  const selectedSubjects = useMemo(
    () =>
      demo.selectedIds
        .map((id) => demo.subjectById[id])
        .filter(Boolean),
    [demo.selectedIds, demo.subjectById],
  );

  const focusSubject = useMemo(() => {
    if (selectedSubjects.length > 0) return selectedSubjects[0]!;
    if (demo.inspectId) return demo.subjectById[demo.inspectId] ?? null;
    return null;
  }, [demo.inspectId, demo.subjectById, selectedSubjects]);

  const resultSubjects = demo.resultIds
    .map((id) => demo.subjectById[id])
    .filter(Boolean);

  const leadSubject = leadSubjectForBatch(resultSubjects) ?? resultSubjects[0];

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveSoundEnabled(next);
      return next;
    });
  };

  const demoRevealAllowed = isLiveRevealActionAllowed("demo");

  return (
    <div className="bw-reveal">
      <HomeNav />

      <main className="bw-reveal__shell">
        <div className="bw-reveal__fx" aria-hidden="true">
          <img
            className="bw-reveal__atmosphere"
            src={HOME_ASSETS.atmosphere}
            alt=""
            width={1672}
            height={941}
            decoding="async"
          />
          <img
            className="bw-reveal__lab"
            src={HOME_ASSETS.labOverlay}
            alt=""
            width={1536}
            height={1024}
            loading="lazy"
            decoding="async"
          />
          <img
            className="bw-reveal__classified"
            src={HOME_ASSETS.classified}
            alt=""
            width={800}
            height={600}
            loading="lazy"
            decoding="async"
          />
          <div className="bw-reveal__green-wash" />
          <div className="bw-reveal__grain" />
          <div className="bw-reveal__vignette" />
          <div className="bw-reveal__static" />
        </div>

        <section className="rv-page">
          <RevealModeTabs mode={pageMode} onChange={setPageMode} />

          {pageMode === "real" ? (
            <p className="rv-page__demo-banner rv-page__demo-banner--live" role="status">
              READ-ONLY HOLDER TERMINAL — Connects to Ethereum mainnet for ownership and
              mint progress only. No transactions, metadata, or live declassification.
            </p>
          ) : (
            <p className="rv-page__demo-banner" role="status">
              TRAINING DEMO — Simulated wallet, practice portraits, and local declassification
              animations only. Not your on-chain NFTs.
            </p>
          )}

          <header className="rv-page__header">
            <p className="rv-page__eyebrow">Blackwater Labs // Classified</p>
            <h1 className="rv-page__title">BLACKWATER // SUBJECT DECLASSIFICATION</h1>
            <p className="rv-page__lead">
              Every subject has a story. Some are better left sealed.
            </p>
          </header>

          {pageMode === "demo" ? (
            <div className="rv-page__tools">
              <button
                type="button"
                className={`rv-btn rv-btn--ghost rv-sound-toggle${soundEnabled ? " is-on" : ""}`}
                onClick={toggleSound}
                aria-pressed={soundEnabled}
              >
                {soundEnabled ? "SFX ON" : "SFX OFF"}
              </button>
            </div>
          ) : null}

          {pageMode === "demo" ? (
            <RevealDemoControls
              scenario={demo.scenario}
              onScenarioChange={demo.setScenario}
              onReset={demo.resetDemo}
            />
          ) : null}

          {pageMode === "real" ? (
            <LiveSupplyStats snapshot={liveSupply} onRefresh={() => void refreshSupply()} />
          ) : (
            <div className="rv-terminal-stats">
              <div className="rv-terminal-stats__row">
                <span>COLLECTION</span>
                <strong>{REVEAL_COLLECTION.totalSupply.toLocaleString()}</strong>
              </div>
              <div className="rv-terminal-stats__row">
                <span>MILESTONE</span>
                <strong>{REVEAL_COLLECTION.revealMilestone.toLocaleString()}</strong>
              </div>
              <div className="rv-terminal-stats__row">
                <span>DEMO MINTS</span>
                <strong>{demo.mintProgress.toLocaleString()}</strong>
              </div>
              <div className="rv-terminal-stats__row rv-terminal-stats__row--wide">
                <span>STATUS</span>
                <strong>{demo.statusLabel}</strong>
              </div>
            </div>
          )}

          {pageMode === "real" ? (
            <>
              <RealWalletPanel
                shortAddress={realWallet.shortAddress}
                isConnected={realWallet.isConnected}
                wrongNetwork={realWallet.wrongNetwork}
                isConnectPending={realWallet.isConnectPending}
                isSwitchPending={realWallet.isSwitchPending}
                connectError={realWallet.connectError}
                holdings={realWallet.holdings}
                onConnect={realWallet.connectInjected}
                onDisconnect={() => realWallet.disconnect()}
                onSwitchNetwork={realWallet.switchToMainnet}
                onRefreshHoldings={realWallet.reloadHoldings}
              />

              {realWallet.isConnected && !realWallet.wrongNetwork ? (
                <>
                  <LiveSubjectRecord
                    tokenId={liveFocusTokenId}
                    walletLabel={realWallet.shortAddress}
                  />

                  {realWallet.holdings.tokenIds.length > 0 ? (
                    <div className="rv-grid">
                      {realWallet.holdings.tokenIds.map((tokenId) => (
                        <OwnedSubjectCard
                          key={tokenId}
                          tokenId={tokenId}
                          selected={liveFocusTokenId === tokenId}
                          onSelect={() => setLiveFocusTokenId(tokenId)}
                        />
                      ))}
                    </div>
                  ) : null}

                  <div className="rv-mobile-reveal-bar">
                    <button type="button" className="rv-btn rv-btn--primary rv-btn--breach" disabled>
                      LIVE DECLASSIFICATION DISABLED
                    </button>
                  </div>
                </>
              ) : (
                <p className="rv-hint">
                  Connect an Ethereum wallet on mainnet to view your sealed Blackwater Rats.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="rv-wallet">
                {demo.walletConnected ? (
                  <>
                    <p className="rv-wallet__addr">
                      DEMO WALLET // 0xDEMO…REVEAL (simulated)
                    </p>
                    <button
                      type="button"
                      className="rv-btn rv-btn--ghost"
                      onClick={demo.disconnectDemoWallet}
                    >
                      DISCONNECT DEMO WALLET
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="rv-btn rv-btn--primary"
                    onClick={demo.connectDemoWallet}
                  >
                    CONNECT DEMO WALLET
                  </button>
                )}
                <a
                  href={BLACKWATER_OPENSEA_MINT_URL}
                  className="rv-btn rv-btn--ghost"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  VIEW ON OPENSEA
                </a>
              </div>

              {demo.walletConnected ? (
                <>
                  <ContainmentChamber
                    focusSubject={focusSubject}
                    selectedSubjects={selectedSubjects}
                    queueCount={demo.selectedIds.length}
                    revealed={
                      focusSubject ? demo.isRevealed(focusSubject.id) : false
                    }
                  />

                  {!demo.revealUnlocked ? (
                    <p className="rv-lock" role="status">
                      Declassification locked until demo mint progress reaches 1,111.
                      Adjust milestone simulation above.
                    </p>
                  ) : null}

                  <div className="rv-toolbar">
                    <p className="rv-toolbar__count">
                      {demo.selectedIds.length} subject
                      {demo.selectedIds.length === 1 ? "" : "s"} queued for declassification
                    </p>
                    <div className="rv-toolbar__actions">
                      <button
                        type="button"
                        className="rv-btn rv-btn--ghost rv-btn--compact"
                        onClick={demo.selectAllSealed}
                        disabled={!demo.revealUnlocked}
                      >
                        SELECT ALL SEALED
                      </button>
                      <button
                        type="button"
                        className="rv-btn rv-btn--ghost rv-btn--compact"
                        onClick={demo.clearSelection}
                      >
                        CLEAR
                      </button>
                    </div>
                  </div>

                  <div className="rv-grid">
                    {demo.subjects.map((subject) => (
                      <SubjectCard
                        key={subject.id}
                        subject={subject}
                        revealed={demo.isRevealed(subject.id)}
                        selected={demo.selectedIds.includes(subject.id)}
                        selectable={demo.revealUnlocked && !demo.isRevealed(subject.id)}
                        onToggle={() => demo.toggleSelect(subject.id)}
                        onInspect={() => demo.setInspectId(subject.id)}
                      />
                    ))}
                  </div>

                  {focusSubject &&
                  demo.isRevealed(focusSubject.id) &&
                  demo.phase === "idle" ? (
                    <aside className="rv-inspect" aria-labelledby="rv-inspect-title">
                      <h2 id="rv-inspect-title" className="rv-inspect__title">
                        DOSSIER — {focusSubject.codename}
                      </h2>
                      <p className="rv-inspect__label">{focusSubject.revealedLabel}</p>
                      <p
                        className={`rv-dossier__tier rv-dossier__tier--${focusSubject.mockRarityTier}`}
                      >
                        {mockRarityLabel(focusSubject.mockRarityTier)}
                      </p>
                      <dl className="rv-results__traits">
                        {focusSubject.mockTraits.map((t) => (
                          <div key={t.label}>
                            <dt>{t.label}</dt>
                            <dd>{t.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </aside>
                  ) : null}

                  <div className="rv-mobile-reveal-bar">
                    <button
                      type="button"
                      className="rv-btn rv-btn--primary rv-btn--breach"
                      disabled={
                        !demoRevealAllowed ||
                        !demo.revealUnlocked ||
                        demo.selectedIds.length === 0
                      }
                      onClick={() => void demo.beginDemoReveal()}
                    >
                      AUTHORISE DECLASSIFICATION ({demo.selectedIds.length || 0})
                    </button>
                  </div>
                </>
              ) : (
                <p className="rv-hint">
                  Connect the demo wallet to access the training terminal.
                </p>
              )}
            </>
          )}

          <p className="rv-contract rv-contract--muted">
            Contract (read-only reference):{" "}
            <code>{REVEAL_COLLECTION.contractAddress}</code>
          </p>
        </section>
      </main>

      {pageMode === "demo" && demo.phase === "animating" && leadSubject ? (
        <RevealLabAnimation
          subjectCount={demo.resultIds.length}
          batchSubjects={resultSubjects}
          leadSubject={leadSubject}
          soundEnabled={soundEnabled}
          onComplete={demo.completeAnimation}
          onSkip={demo.skipAnimation}
        />
      ) : null}

      {pageMode === "demo" && demo.phase === "results" && resultSubjects.length > 0 ? (
        <RevealResultsPanel
          subjects={resultSubjects}
          inspectId={demo.inspectId}
          onInspect={demo.setInspectId}
          onClose={demo.dismissResults}
        />
      ) : null}
    </div>
  );
}
