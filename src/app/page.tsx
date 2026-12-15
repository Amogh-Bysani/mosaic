import Link from "next/link";
import { ArrowRight, Layers3, MonitorUp, Sparkles } from "lucide-react";
export default function Home() {
  return (
    <main className="landing">
      <nav>
        <div className="brand">
          <i>M</i>
          <b>Mosaic</b>
        </div>
        <span>Built for work in motion</span>
      </nav>
      <section>
        <div className="eyebrow">
          <Sparkles size={14} />
          AI-directed collaborative meetings
        </div>
        <h1>
          Every screen.
          <br />
          <em>One shared workspace.</em>
        </h1>
        <p>
          Mosaic replaces one-presenter-at-a-time screen sharing with a spatial canvas where every
          source stays live, visible, and organized around the decision at hand.
        </p>
        <div className="cta">
          <Link className="main" href="/demo">
            Explore guided demo <ArrowRight size={17} />
          </Link>
          <Link href="/workspace/demo-room">
            Preview live workspace <MonitorUp size={17} />
          </Link>
        </div>
        <small>No credentials needed for the guided demo</small>
      </section>
      <div className="hero-cards">
        <div className="hc a">
          <span>Revenue Performance</span>
          <b>$4.82M</b>
          <i></i>
        </div>
        <div className="hc b">
          <span>Q4 Forecast Model</span>
          {[1, 2, 3, 4].map((x) => (
            <i key={x} />
          ))}
        </div>
        <div className="hc c">
          <span>Q3 Review Deck</span>
          <b>
            Growth held.
            <br />
            Mix shifted.
          </b>
        </div>
      </div>
      <footer>
        <span>
          <Layers3 size={15} />
          Multiple live workspaces
        </span>
        <span>
          <Sparkles size={15} />
          Intent-aware layouts
        </span>
        <span>
          <MonitorUp size={15} />
          Personal + shared canvases
        </span>
      </footer>
    </main>
  );
}
