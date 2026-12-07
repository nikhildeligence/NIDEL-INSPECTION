/*
LOGIN AND SIGN-UP PAGE: one form serves both. Data flow: form -> api() in
src/lib/supabase.js -> account-service.js -> Supabase. Styles: auth.css.
*/
import React, { useEffect, useState } from "react";
import {
  House,
  Check,
  ClipboardCheck,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";
import "./auth.css";
import { api, supabaseReady } from "../../lib/supabase.js";
import Brand from "./Brand.jsx";

// One form serves login and signup. signup determines whether extra registration fields appear.
export default function AccountPage({ signup, authenticated, navigate }) {
  // State holds the chosen role, password visibility, entered password and feedback. busy prevents repeat submissions.
  const [role, setRole] = useState("client"),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [password, setPassword] = useState(""),
    [notice, setNotice] = useState(""),
    [intro, setIntro] = useState(true);
  // The form fields rise in one after another only when the page opens
  // (styles: PAGE MOTION in auth.css). Fields that appear later show at once.
  useEffect(() => {
    const done = setTimeout(() => setIntro(false), 1600);
    return () => clearTimeout(done);
  }, []);
  // Prevent browser form reload, compare signup passwords, then call the account service.
  // No session after signup means email confirmation is needed; finally clears the busy state.
  async function submit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    const f = new FormData(e.currentTarget);
    if (signup && password !== f.get("confirm")) {
      setError("Your passwords don’t match. Please check them.");
      return;
    }
    setBusy(true);
    try {
      const r = await api(signup ? "signup" : "login", {
        name: f.get("name"),
        email: f.get("email"),
        password,
        role,
        company: f.get("company"),
      });
      if (r.confirmationRequired) {
        setNotice(
          "Check your inbox for a confirmation link if your address is eligible. Open it in this browser to finish signing up. If you already have an account, log in.",
        );
        setPassword("");
      } else authenticated(r.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="account-page">
      <aside className="account-story">
        <Brand />
        <div className="story-content">
          <span className="eyebrow">A LITTLE CLARITY GOES A LONG WAY</span>
          <h1>
            {signup ? (
              <>
                Good things start
                <br />
                with a <span className="serif">clear view.</span>
              </>
            ) : (
              <>
                Your next chapter.
                <br />A familiar <span className="serif">place.</span>
              </>
            )}
          </h1>
          <p>
            {signup
              ? "Whether you’re booking an inspection or looking a little closer, there’s a place for you here."
              : "Pick up where you left off. Your inspections, your details, your workspace."}
          </p>
          <div className="auth-house" aria-hidden="true">
            <House strokeWidth={0.8} />
            <div className="house-window" />
            <span className="house-check">
              <Check size={24} />
            </span>
            <div className="house-ground" />
          </div>
          <div className="story-caption">
            <ShieldCheck size={20} />
            <span>
              Thoughtful inspections.
              <br />
              <strong>Clearer decisions.</strong>
            </span>
          </div>
        </div>
        <span className="story-bottom">
          RESIDENTIAL & COMMERCIAL · MADE FOR CANADA
        </span>
      </aside>
      <section className={"account-main" + (intro ? " is-intro" : "")}>
        <header>
          <a href="/">Back to home</a>
          <span>
            {signup ? "Already a member?" : "New to Nidel?"}{" "}
            <a
              href={signup ? "/login" : "/signup"}
              onClick={(e) => {
                e.preventDefault();
                navigate(signup ? "/login" : "/signup");
              }}
            >
              {signup ? "Log in" : "Sign up"}
            </a>
          </span>
        </header>
        <div className="account-form-wrap">
          <div className="account-heading">
            <span className="eyebrow">
              {signup ? "MAKE YOURSELF AT HOME" : "WELCOME BACK"}
            </span>
            <h2>
              {signup ? "Create your account." : "Good to see you again."}
            </h2>
            <p>
              {signup
                ? "First, tell us how you’ll use Nidel."
                : "One login. We’ll take you to your workspace."}
            </p>
          </div>
          <form onSubmit={submit} className="account-form">
            {!supabaseReady && (
              <p className="form-error" role="status">
                Account setup is in progress. Supabase must be connected before
                you can sign up or log in.
              </p>
            )}
            {signup && (
              <>
                <fieldset className="role-picker">
                  <legend>I’m joining as a</legend>
                  {[
                    {
                      id: "client",
                      title: "Client",
                      desc: "I’m booking an inspection",
                      Icon: House,
                    },
                    {
                      id: "inspector",
                      title: "Inspector",
                      desc: "I carry out inspections",
                      Icon: ClipboardCheck,
                    },
                  ].map(({ id, title, desc, Icon }) => (
                    <label
                      key={id}
                      className={"role-option " + (role === id ? "chosen" : "")}
                    >
                      <input
                        type="radio"
                        name="role"
                        value={id}
                        checked={role === id}
                        onChange={() => setRole(id)}
                      />
                      <div className="role-top">
                        <Icon size={23} />
                        <span className="radio-circle">
                          {role === id && <span />}
                        </span>
                      </div>
                      <strong>{title}</strong>
                      <span>{desc}</span>
                    </label>
                  ))}
                </fieldset>
                <p className="role-explanation">
                  {role === "client"
                    ? "For home buyers, property owners, and people arranging an inspection."
                    : "For professionals inspecting residential or commercial properties. Your credentials can be added later."}
                </p>
                <label>
                  Full name
                  <input
                    name="name"
                    autoComplete="name"
                    placeholder="Your full name"
                    minLength={2}
                    maxLength={100}
                    required
                    disabled={busy}
                  />
                </label>
                {role === "inspector" && (
                  <label>
                    Company name <span className="optional">(optional)</span>
                    <input
                      name="company"
                      autoComplete="organization"
                      placeholder="Your inspection company"
                      maxLength={120}
                      disabled={busy}
                    />
                  </label>
                )}
              </>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                maxLength={254}
                required
                disabled={busy}
              />
            </label>
            <label>
              Password
              <div className="password-input">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={
                    signup ? "Create a password" : "Enter your password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={signup ? 10 : undefined}
                  maxLength={128}
                  required
                  disabled={busy}
                  aria-describedby={signup ? "password-help" : undefined}
                />
                <button
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  aria-pressed={show}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </label>
            {signup && (
              <>
                <p id="password-help" className="field-hint">
                  At least 10 characters. A few memorable words work well.
                </p>
                <label>
                  Confirm password
                  <input
                    name="confirm"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Enter your password again"
                    required
                    disabled={busy}
                  />
                </label>
              </>
            )}
            {notice && (
              <p className="confirmation-notice" role="status">
                {notice}
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !supabaseReady}
              className="button button-dark submit-account"
            >
              {busy
                ? "One moment…"
                : signup
                  ? `Create ${role} account`
                  : "Log in"}
            </button>
            <p className="local-account-note">
              Your account is managed by Supabase. Your role determines which
              workspace opens after login.
            </p>
          </form>
          <div className="account-form-footer">
            <ShieldCheck size={16} />
            <span>
              {signup
                ? "Your role helps us personalise your workspace."
                : "No need to select a role. Your account remembers it."}
            </span>
          </div>
        </div>
        <footer className="account-footer">
          © {new Date().getFullYear()} Nidel Inspect{" "}
          <span>Every detail. A clearer picture.</span>
        </footer>
      </section>
    </main>
  );
}
