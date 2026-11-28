import { useEffect } from "react";
import { Link } from "react-router-dom";
import HomeNav from "../components/home/HomeNav";
import { BLACKWATER_OPENSEA_MINT_URL } from "../lib/blackwaterLinks";
import { HOME_ASSETS } from "../lib/homeAssets";

export default function FcfsPage() {
  useEffect(() => {
    document.title = "Minted Out — Blackwater Labs";
    document.documentElement.classList.add("rz2-page-scroll");
    document.body.classList.add("rz2-page-scroll", "bw-fcfs-active");

    return () => {
      document.documentElement.classList.remove("rz2-page-scroll");
      document.body.classList.remove("rz2-page-scroll", "bw-fcfs-active");
    };
  }, []);

  return (
    <div className="bw-fcfs">
      <HomeNav />

      <main className="bw-fcfs__shell">
        <div className="bw-fcfs__fx" aria-hidden="true">
          <img
            className="bw-fcfs__atmosphere"
            src={HOME_ASSETS.atmosphere}
            alt=""
            width={1672}
            height={941}
            decoding="async"
          />
          <div className="bw-fcfs__grain" />
          <div className="bw-fcfs__vignette" />
        </div>

        <section className="fcfs-page">
          <header className="fcfs-page__header">
            <p className="fcfs-page__eyebrow">Blackwater Labs</p>
            <h1 className="fcfs-page__title">
              MINTED OUT<span className="fcfs-page__title-arrow"> →</span>
            </h1>
            <p className="fcfs-page__lead">
              The mint is complete, so FCFS clearance is closed. The streets
              belong to the holders now.
            </p>
          </header>
          <div className="fcfs-page__actions">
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
