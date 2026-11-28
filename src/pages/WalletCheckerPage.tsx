import { useEffect } from "react";
import { Link } from "react-router-dom";
import HomeNav from "../components/home/HomeNav";
import { BLACKWATER_OPENSEA_MINT_URL } from "../lib/blackwaterLinks";
import { HOME_ASSETS } from "../lib/homeAssets";

export default function WalletCheckerPage() {
  useEffect(() => {
    document.title = "Minted Out — Blackwater Labs";
    document.documentElement.classList.add("rz2-page-scroll");
    document.body.classList.add("rz2-page-scroll", "bw-whitelist-active");

    return () => {
      document.documentElement.classList.remove("rz2-page-scroll");
      document.body.classList.remove("rz2-page-scroll", "bw-whitelist-active");
    };
  }, []);

  return (
    <div className="bw-whitelist">
      <HomeNav />

      <main className="bw-whitelist__shell">
        <div className="bw-whitelist__fx" aria-hidden="true">
          <img
            className="bw-whitelist__atmosphere"
            src={HOME_ASSETS.atmosphere}
            alt=""
            width={1672}
            height={941}
            decoding="async"
          />
          <img
            className="bw-whitelist__lab"
            src={HOME_ASSETS.labOverlay}
            alt=""
            width={1536}
            height={1024}
            loading="lazy"
            decoding="async"
          />
          <div className="bw-whitelist__grain" />
          <div className="bw-whitelist__vignette" />
        </div>

        <section className="wl-page">
          <header className="wl-page__header">
            <p className="wl-page__eyebrow">Collection closed</p>
            <h1 className="wl-page__title">
              MINTED OUT<span className="wl-page__title-arrow"> →</span>
            </h1>
            <p className="wl-page__lead">
              All 4,444 Blackwater Rats have been minted. Clearance lookups are
              no longer a mint tool. View the collection, or flex the Rats you hold.
            </p>
          </header>
          <div className="wl-page__actions">
            <a
              className="bw-home__cta"
              href={BLACKWATER_OPENSEA_MINT_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on OpenSea
            </a>
            <Link className="bw-home__cta bw-home__cta--secondary" to="/flex">
              Flex Your Rats
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
