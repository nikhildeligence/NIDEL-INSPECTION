/*
HOMEPAGE: Marketing sections and interactive demonstration. Styles: ../../styles/global.css.
React components are functions returning JSX (HTML-like page markup).
useState remembers values; its setter asks React to redraw the screen.
useEffect runs work after rendering; useRef holds an element or persistent value.
Read src/app/AppRouter.jsx next for pages, signup, login and dashboards.
*/
import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  Check,
  Plus,
  Camera,
  FileCheck2,
  CalendarDays,
  ShieldCheck,
  X,
  Menu,
  Play,
  House,
  Building2,
  CheckCheck,
  ScanLine,
} from "lucide-react";

// Reusable brand link in the homepage header and footer.

function Logo() {
  return (
    <a href="#" className="brand" aria-label="Nidel Inspect home">
      <span className="brand-icon">
        <House size={29} strokeWidth={1.7} />
        <Check size={13} className="logo-check" strokeWidth={3} />
      </span>
      <span>
        NIDEL<span className="brand-sub">INSPECT</span>
      </span>
    </a>
  );
}

// Draw the house with SVG. active chooses the hotspot; onSelect tells the parent what was clicked.

function HouseScene({ active, onSelect }) {
  return (
    <div className="house-scene">
      <svg
        viewBox="0 0 660 520"
        role="img"
        aria-label="Architectural illustration of a home, with roof, exterior and foundation inspection points"
      >
        <defs>
          <linearGradient id="wall" x2="0" y2="1">
            <stop stopColor="#f7f5ed" />
            <stop offset="1" stopColor="#d8ded1" />
          </linearGradient>
          <linearGradient id="roof" x2="1" y2="1">
            <stop stopColor="#31594e" />
            <stop offset="1" stopColor="#142f29" />
          </linearGradient>
          <pattern
            id="lines"
            width="13"
            height="13"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 13H13" stroke="#b8c5b9" strokeWidth=".65" />
          </pattern>
          <filter id="shadow">
            <feGaussianBlur stdDeviation="13" />
          </filter>
        </defs>
        <ellipse
          cx="346"
          cy="437"
          rx="240"
          ry="26"
          fill="#173d2a"
          opacity=".12"
          filter="url(#shadow)"
        />
        <g className="ground">
          <path d="m40 380 282-139 302 142-280 133Z" fill="#d3dfc3" />
          <path d="m40 380 304 136 280-133v12L344 529 40 392Z" fill="#b7c8a9" />
          <path
            d="m65 383 258-128 270 128-248 122Z"
            fill="none"
            stroke="#a8bd98"
            strokeDasharray="4 6"
          />
        </g>
        <path d="m306 386 73-34 129 74-72 37Z" fill="#eeeee2" />
        <path
          d="m325 393 69-33m-47 46 69-33m-46 47 69-34m-45 47 68-34"
          stroke="#cbd1c3"
        />
        <g className="house-body">
          <path
            d="M135 258 321 166l188 90v121l-185 91-189-91Z"
            fill="url(#wall)"
          />
          <path d="m324 253 185-90v214l-185 91Z" fill="#c3cdbd" />
          <path d="m135 258 189 89v121l-189-91Z" fill="url(#lines)" />
          <path d="m324 347 185-91v121l-185 91Z" fill="url(#lines)" />
          <path d="M117 263 228 116l204 94-108 145Z" fill="url(#roof)" />
          <path d="m228 116 200 94 104 51-105-146Z" fill="#577266" />
          <path d="m117 263 207 99 209-101-7-9-202 95-201-95Z" fill="#193b31" />
          <path
            d="m228 116 200 94m-215-72 199 94m-215-71 199 94m-215-71 199 94m-215-71 199 94m-215-71 199 94"
            stroke="#8da398"
            strokeWidth="1"
            opacity=".35"
          />
          <path d="m383 156 22-11 23 11v52l-23 11-22-11Z" fill="#a7b6a2" />
          <path d="m380 155 25-13 27 13-27 13Z" fill="#e5e9d9" />
          <path
            d="m164 301 49 23v63l-49-24Z"
            fill="#42685e"
            stroke="#f7f6eb"
            strokeWidth="6"
          />
          <path
            d="m188 313 0 62m-23-33 48 24"
            stroke="#e7eee0"
            strokeWidth="3"
          />
          <path
            d="m251 343 45 22v69l-45-22Z"
            fill="#577468"
            stroke="#f5f3e8"
            strokeWidth="6"
          />
          <circle cx="285" cy="403" r="3" fill="#dbedb0" />
          <path
            d="m355 350 58-29v62l-58 29Z"
            fill="#45675c"
            stroke="#edf0e4"
            strokeWidth="6"
          />
          <path
            d="m384 337 0 61m-28-18 57-28"
            stroke="#e6ecdf"
            strokeWidth="3"
          />
          <path
            d="m444 307 38-19v62l-38 19Z"
            fill="#46695f"
            stroke="#edf0e4"
            strokeWidth="5"
          />
          <path d="m463 298 0 61" stroke="#e6ecdf" strokeWidth="3" />
          <path d="m243 417 57 27 19-9-57-27Z" fill="#e2e5d8" />
          <path d="m243 417 57 27v9l-57-27Z" fill="#a4b4a0" />
          <path d="m143 378 90 42v14l-90-43Z" fill="#6e895c" />
          <g fill="#779365">
            <ellipse cx="164" cy="382" rx="16" ry="19" />
            <ellipse cx="188" cy="394" rx="20" ry="19" />
            <ellipse cx="215" cy="408" rx="17" ry="17" />
          </g>
        </g>
        <g className="tree">
          <path d="M555 357v67" stroke="#7f8f6d" strokeWidth="9" />
          <ellipse cx="555" cy="330" rx="34" ry="60" fill="#7e996c" />
          <ellipse cx="545" cy="319" rx="24" ry="45" fill="#8ea97b" />
          <path
            d="m555 381-14-21m14-1 16-23"
            stroke="#6e885f"
            strokeWidth="3"
          />
        </g>
        <g>
          <path d="M92 332v51" stroke="#86936c" strokeWidth="7" />
          <ellipse cx="92" cy="310" rx="24" ry="40" fill="#9eb485" />
        </g>
        {/* Outline that draws the house on first load, then fades away (styles: HOMEPAGE MOTION). */}
        <g className="house-draw" aria-hidden="true">
          <path pathLength="1" d="m40 380 282-139 302 142-280 133Z" />
          <path
            pathLength="1"
            d="M135 258 321 166l188 90v121l-185 91-189-91Z"
          />
          <path pathLength="1" d="M324 253v215" />
          <path pathLength="1" d="M117 263 228 116l204 94-108 145Z" />
          <path pathLength="1" d="m228 116 200 94 104 51-105-146Z" />
          <path pathLength="1" d="m383 156 22-11 23 11v52l-23 11-22-11Z" />
          <path pathLength="1" d="m164 301 49 23v63l-49-24Z" />
          <path pathLength="1" d="m251 343 45 22v69l-45-22Z" />
          <path pathLength="1" d="m355 350 58-29v62l-58 29Z" />
          <path pathLength="1" d="m444 307 38-19v62l-38 19Z" />
          <ellipse pathLength="1" cx="555" cy="330" rx="34" ry="60" />
          <ellipse pathLength="1" cx="92" cy="310" rx="24" ry="40" />
        </g>
        <path
          className="scan"
          d="M116 279 325 377 530 276"
          fill="none"
          stroke="#c3e887"
          strokeWidth="3"
          opacity=".7"
        />
      </svg>
      {[
        { x: 49, y: 37, label: "Roof", id: 0 },
        { x: 66, y: 65, label: "Exterior", id: 1 },
        // Foundation sits on the right wall's base, clear of the details card.
        { x: 60, y: 75, label: "Foundation", id: 2 },
      ].map((p) => (
        <button
          key={p.id}
          style={{ left: p.x + "%", top: p.y + "%" }}
          className={"hotspot " + (active === p.id ? "selected" : "")}
          onClick={() => onSelect(p.id)}
          aria-label={"Explore " + p.label}
          aria-pressed={active === p.id}
        >
          <Plus size={17} />
        </button>
      ))}
    </div>
  );
}

// Demonstration text for the house hotspots, not saved inspection records.

const details = [
  {
    title: "Roof & drainage",
    text: "Keep observations and photos connected to the right part of the property.",
    status: "Evidence in the right place",
  },
  {
    title: "Exterior & envelope",
    text: "Document the details that matter, from windows and walls to visible wear.",
    status: "A clearer record of every detail",
  },
  {
    title: "Structure & foundation",
    text: "Give each finding a location, a note, and the context your client needs.",
    status: "From observation to understanding",
  },
];
// Gentle motion (styles: HOMEPAGE MOTION in global.css). Sections marked
// data-reveal fade up once as they scroll into view, the header turns frosted
// after the first scroll, and the house intro plays once. People who ask their
// device for less motion see everything straight away, without animation.
function useHomeMotion(root) {
  const [scrolled, setScrolled] = useState(false),
    [intro, setIntro] = useState(true);
  // Runs before the first paint, so nothing flashes before it is hidden.
  useLayoutEffect(() => {
    // A "stagger" group shows its children one by one, each as it comes into view.
    const items = [
      ...(root.current?.querySelectorAll("[data-reveal]") || []),
    ].flatMap((el) =>
      el.dataset.reveal === "stagger" ? [...el.children] : [el],
    );
    const show = (el) => el.setAttribute("data-shown", "");
    const calm = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (calm || !("IntersectionObserver" in window)) {
      items.forEach(show);
      return;
    }
    document.documentElement.classList.add("home-motion");
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
            show(entry.target);
            watcher.unobserve(entry.target);
          }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    items.forEach((el) => watcher.observe(el));
    return () => {
      watcher.disconnect();
      document.documentElement.classList.remove("home-motion");
    };
  }, [root]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const done = setTimeout(() => setIntro(false), 2400);
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(done);
    };
  }, []);
  return { scrolled, intro };
}
// Homepage state controls the selected hotspot, dialog, mobile menu and demo slide.
function App() {
  const [active, setActive] = useState(0),
    [modal, setModal] = useState(null),
    [menu, setMenu] = useState(false),
    [step, setStep] = useState(0);
  // Keep a reference to the native dialog so the effect can open or close it.
  const dialog = useRef(null),
    page = useRef(null);
  const { scrolled, intro } = useHomeMotion(page);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [modal]);
  // Login/signup actions go to account pages; other actions select a local dialog.
  const open = (type) => {
    setMenu(false);
    if (type === "Log in" || type === "Sign up") {
      location.assign(type === "Log in" ? "/login" : "/signup");
      return;
    }
    setModal(type);
  };
  return (
    <>
      <header className={"site-header" + (scrolled ? " is-scrolled" : "")}>
        <div className="shell flex items-center justify-between">
          <Logo />
          <nav className="desktop-nav" aria-label="Main navigation">
            <a href="#approach">Why Nidel</a>
            <a href="#workflow">How it works</a>
            <a href="#built-for">Who it’s for</a>
          </nav>
          <div className="flex items-center gap-6">
            <button className="login" onClick={() => open("Log in")}>
              Log in
            </button>
            <button
              className="button button-dark nav-signup"
              onClick={() => open("Sign up")}
            >
              Sign up <Plus size={16} />
            </button>
            <button
              className="mobile-toggle"
              aria-label="Toggle navigation"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {menu && (
          <nav className="mobile-nav">
            <a onClick={() => setMenu(false)} href="#approach">
              Why Nidel
            </a>
            <a onClick={() => setMenu(false)} href="#workflow">
              How it works
            </a>
            <a onClick={() => setMenu(false)} href="#built-for">
              Who it’s for
            </a>
            <button onClick={() => open("Sign up")}>Sign up</button>
          </nav>
        )}
      </header>
      <main ref={page}>
        <section className="hero shell">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="little-line" /> A BETTER WAY TO INSPECT
            </div>
            <h1>
              <span className="hero-line">Every detail.</span>{" "}
              <span className="hero-line">
                A clearer <span className="serif">picture.</span>
              </span>
            </h1>
            <p className="hero-description">
              Less paperwork. More perspective.
              <br />
              Bring your inspections, photos, and reports together — and make
              your next move with confidence.
            </p>
            <div className="hero-actions">
              <button
                className="button button-dark"
                onClick={() => open("Sign up")}
              >
                Let’s get started <Plus size={18} />
              </button>
              <button className="demo-button" onClick={() => open("demo")}>
                <span>
                  <Play size={13} fill="currentColor" />
                </span>
                See how it works
              </button>
            </div>
            <div className="hero-note">
              <ShieldCheck size={17} /> Built around your work. Designed for
              peace of mind.
            </div>
          </div>
          <div className={"hero-art" + (intro ? " is-intro" : "")}>
            <div className="art-grid" />
            <div className="art-caption">
              <ScanLine size={17} />
              <span>A HOME. EVERY ANGLE.</span>
            </div>
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <HouseScene active={active} onSelect={setActive} />
            <div className="inspection-tag">
              <span className="tag-icon">
                <CheckCheck size={19} />
              </span>
              <div>
                <strong>Details make the difference.</strong>
                <small>A little clarity goes a long way.</small>
              </div>
            </div>
            <div className="detail-card" key={active}>
              <div className="flex items-center justify-between">
                <span className="card-kicker">EXPLORE THE DETAILS</span>
                <span className="tiny-pages">{active + 1} / 3</span>
              </div>
              <h3>{details[active].title}</h3>
              <p>{details[active].text}</p>
              <div className="card-status">
                <Check size={14} />
                {details[active].status}
              </div>
            </div>
            <div className="art-bottom">
              <span>ILLUSTRATIVE PROPERTY</span>
              <span>Tap + to take a closer look</span>
            </div>
          </div>
        </section>
        <div className="principles" data-reveal="strip">
          <div className="shell flex flex-wrap items-center justify-between gap-6">
            <span>Good inspections start with a clear view.</span>
            <div>
              <Camera size={19} /> Capture the detail
            </div>
            <div>
              <FileCheck2 size={19} /> Connect the story
            </div>
            <div>
              <ShieldCheck size={19} /> Move with confidence
            </div>
          </div>
        </div>
        {/* Introductory platform information. */}
        <section id="approach" className="approach shell">
          <div data-reveal="up">
            <div className="eyebrow">LESS FRICTION. MORE FOCUS.</div>
            <h2>
              Built for the work.
              <br />
              <span className="serif">And the people behind it.</span>
            </h2>
          </div>
          <div className="approach-right" data-reveal="up">
            <p>
              An inspection is more than a checklist. It’s understanding a
              property, noticing what matters, and helping someone make an
              informed decision.
            </p>
            <p>
              Nidel brings that journey into focus. One thoughtful workspace,
              from the first appointment to the final report.
            </p>
          </div>
        </section>
        {/* Marketing overview of the planned workflow; these cards do not implement bookings or reports. */}
        <section id="workflow" className="workflow shell">
          <div className="section-top" data-reveal="up">
            <div>
              <div className="eyebrow">FROM FIRST LOOK TO FINAL REPORT</div>
              <h2>A simpler way forward.</h2>
            </div>
            <span className="muted-label">The Nidel workflow</span>
          </div>
          <div className="workflow-grid" data-reveal="stagger">
            {[
              {
                icon: CalendarDays,
                title: "Start organised.",
                desc: "Bring the property, appointment, and scope together so every visit starts with the right context.",
                label: "BEFORE THE VISIT",
              },
              {
                icon: Camera,
                title: "Notice. Capture. Connect.",
                desc: "Keep photos and observations with the right finding. Let the details tell the whole story.",
                label: "AT THE PROPERTY",
              },
              {
                icon: FileCheck2,
                title: "Leave a clear picture.",
                desc: "Turn your findings into an understandable report that gives clients a confident next step.",
                label: "AFTER THE INSPECTION",
              },
            ].map(({ icon: Icon, title, desc, label }, i) => (
              <article key={title} className="workflow-card">
                <div className="workflow-visual">
                  <Icon size={34} strokeWidth={1.3} />
                  {i === 0 ? (
                    <div className="mini-calendar">
                      M T W T F
                      <span>
                        12 13 <b>14</b> 15 16
                      </span>
                    </div>
                  ) : i === 1 ? (
                    <div className="mini-capture">
                      <span />
                      <Check size={16} />
                    </div>
                  ) : (
                    <div className="mini-report">
                      <span />
                      <span />
                      <span />
                      <CheckCheck size={17} />
                    </div>
                  )}
                </div>
                <span className="eyebrow">{label}</span>
                <h3>{title}</h3>
                <p>{desc}</p>
              </article>
            ))}
          </div>
        </section>
        {/* Audience section for residential and commercial users. */}
        <section id="built-for" className="audience shell">
          <div className="audience-title" data-reveal="up">
            <div className="eyebrow">DIFFERENT PROPERTIES. SAME CARE.</div>
            <h2>
              From front doors
              <br />
              to <span className="serif">bigger possibilities.</span>
            </h2>
            <p>
              A considered approach to residential and commercial inspections.
            </p>
          </div>
          <div className="audience-options" data-reveal="stagger">
            <article>
              <House size={27} strokeWidth={1.4} />
              <div>
                <h3>A place to call home.</h3>
                <p>
                  Clarity for homes, buyers, and the inspectors who look a
                  little closer.
                </p>
                <span>RESIDENTIAL</span>
              </div>
            </article>
            <article>
              <Building2 size={27} strokeWidth={1.4} />
              <div>
                <h3>Room for bigger plans.</h3>
                <p>
                  A structured view of buildings, systems, and the details
                  behind a business decision.
                </p>
                <span>COMMERCIAL</span>
              </div>
            </article>
          </div>
        </section>
        <section className="closing shell" data-reveal="up">
          <span className="eyebrow">A FRESH PERSPECTIVE STARTS HERE</span>
          <h2>
            Less to manage.
            <br />
            <span className="serif">More to see.</span>
          </h2>
          <button
            className="button button-lime"
            onClick={() => open("Sign up")}
          >
            Find your clearer picture <Plus size={18} />
          </button>
          <div className="closing-house">
            <House strokeWidth={0.6} />
          </div>
        </section>
      </main>
      <footer className="shell">
        <Logo />
        <span>Thoughtful inspections. Clearer decisions.</span>
        <small>© {new Date().getFullYear()} Nidel Inspect</small>
      </footer>
      <dialog
        ref={dialog}
        onCancel={() => setModal(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setModal(null);
        }}
      >
        <button
          className="modal-close"
          aria-label="Close dialog"
          onClick={() => setModal(null)}
        >
          <X size={22} />
        </button>
        {modal === "demo" ? (
          <div className="demo-modal">
            <div className="eyebrow">A QUICK LOOK AT NIDEL</div>
            <h2>
              {
                [
                  "Prepare with purpose.",
                  "Capture what matters.",
                  "Share a clearer picture.",
                ][step]
              }
            </h2>
            <div className="demo-stage">
              {step === 0 ? (
                <>
                  <CalendarDays size={46} />
                  <strong>Oak House · Sample inspection</strong>
                  <p>Residential inspection</p>
                  <div className="demo-check">
                    <Check size={17} /> Scope and property details together
                  </div>
                </>
              ) : step === 1 ? (
                <>
                  <Camera size={46} />
                  <strong>Roof · North elevation</strong>
                  <p>Photo + observation + location</p>
                  <div className="demo-check">
                    <Check size={17} /> Evidence linked to your finding
                  </div>
                </>
              ) : (
                <>
                  <FileCheck2 size={46} />
                  <strong>A report with context</strong>
                  <p>Observations, photos, and next steps</p>
                  <div className="demo-check">
                    <Check size={17} /> Review before sharing
                  </div>
                </>
              )}
            </div>
            <div className="demo-tabs">
              {["Prepare", "Capture", "Report"].map((s, i) => (
                <button
                  className={i === step ? "active" : ""}
                  onClick={() => setStep(i)}
                  key={s}
                >
                  {s}
                </button>
              ))}
            </div>
            <p className="modal-note">
              Interactive concept preview. Inspection tools are not connected
              yet.
            </p>
          </div>
        ) : (
          <div className="auth-modal">
            <span className="auth-symbol">
              <House size={30} />
            </span>
            <div className="eyebrow">YOUR NEXT CHAPTER WITH NIDEL</div>
            <h2>
              {modal === "Log in" ? "A familiar place." : "A clearer start."}
            </h2>
            <p>
              {modal === "Log in"
                ? "The login experience is coming next."
                : "We’re building a more thoughtful inspection experience."}{" "}
              This homepage is a preview; account registration and sign-in
              aren’t available yet.
            </p>
            <button
              className="button button-dark"
              onClick={() => setModal("demo")}
            >
              Explore the preview <Play size={15} />
            </button>
            <button
              className="modal-switch"
              onClick={() =>
                setModal(modal === "Log in" ? "Sign up" : "Log in")
              }
            >
              {modal === "Log in"
                ? "New to Nidel? Sign up"
                : "Already know Nidel? Log in"}
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
export default App;
