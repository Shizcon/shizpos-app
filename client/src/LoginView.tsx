import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
Armchair,
ArrowRight,
BarChart3,
Calculator,
ChefHat,
Eye,
EyeOff,
KeyRound,
Lock,
Mail,
Package,
QrCode,
ShieldCheck,
UserPlus,
Users,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
SbError,
probeSupabase,
sbRegister,
sbSendPasswordReset,
sbSignIn,
} from "./supabase";
import { permissionForRole, PLATFORM_ROLES, type PermissionLevel } from "./lib";
import heroUrl from "./assets/shizpos-hero.png";

const FIELDS = actionFields<typeof Actions>();

/** Permission level used for navigation gating. The platform role itself
 * (Restaurant Owner, Kitchen Staff, …) is stored on the server account or
 * staff profile and shown as `displayRole`. */
export type Role = PermissionLevel;
export interface Session {
  role: Role;
  displayRole: string;
  email: string;
  name: string;
  /** Supabase user id, present when the session came from Supabase Auth. */
  uid?: string;
  viaSupabase?: boolean;
  /** Plain-language note about how sign-in actually happened (e.g. a
   * server-account fallback because the Supabase setup SQL is pending). */
  notice?: string;
}

const NAVY = "#0a2540";
const GREEN = "#0e9f4e";

const FEATURES: { label: string; icon: typeof QrCode }[] = [
  { label: "QR Table Ordering", icon: QrCode },
  { label: "POS Billing", icon: Calculator },
  { label: "Kitchen Display (KDS)", icon: ChefHat },
  { label: "Table Management", icon: Armchair },
  { label: "Inventory Management", icon: Package },
  { label: "Reports & Analytics", icon: BarChart3 },
  { label: "Staff Management", icon: Users },
];

type Tab = "signin" | "pin" | "register";

const inputCls =
  "w-full rounded-xl border border-slate-300 py-3 pl-10 pr-3 text-base outline-none focus:border-[#0e9f4e] focus:ring-2 focus:ring-[#0e9f4e]/30";
const plainInputCls =
  "w-full rounded-xl border border-slate-300 px-3 py-3 text-base outline-none focus:border-[#0e9f4e] focus:ring-2 focus:ring-[#0e9f4e]/30";
const labelCls = "mt-4 flex items-center gap-2 font-bold first:mt-0";

export function LoginView({ onSignIn }: { onSignIn: (session: Session, remember: boolean) => void }) {
  const [tab, setTab] = useState<Tab>("signin");

  // Sign-in state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [signError, setSignError] = useState("");
  const [resetMsg, setResetMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [sbStatus, setSbStatus] = useState<"checking" | "ready" | "setup-pending" | "offline">("checking");

  // Live Supabase status for the badge under the form — probed from the
  // real project, never assumed.
  useEffect(() => {
    let live = true;
    probeSupabase()
      .then((p) => {
        if (!live) return;
        setSbStatus(!p.reachable ? "offline" : p.tables === "exists" && p.authEnabled ? "ready" : "setup-pending");
      })
      .catch(() => {
        if (live) setSbStatus("offline");
      });
    return () => {
      live = false;
    };
  }, []);

  // PIN state
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");

  // Register state
  const [regRole, setRegRole] = useState<string>("Restaurant Owner");
  const [ownerName, setOwnerName] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("Pakistan");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [branches, setBranches] = useState("1");
  const [regError, setRegError] = useState("");

  const signIn = useMutation({
    mutationFn: async (): Promise<{
      account: { email: string; name: string; role: string };
      viaSupabase: boolean;
      uid?: string;
      notice?: string;
    }> => {
      // Supabase Auth first: the role comes from the account record in
      // the shizpos_accounts table.
      try {
        const sb = await sbSignIn(email.trim(), password);
        // Keep the workspace's server account in step (best effort) so the
        // same credentials also exist locally; it never blocks Supabase.
        await api.loginAccount({ email: email.trim(), password }).catch(() => null);
        return { account: sb.account, viaSupabase: true, uid: sb.auth.uid };
      } catch (e) {
        const fallbackCodes = ["invalid_credentials", "NO_ROLE_RECORD", "email_not_confirmed"];
        if (e instanceof SbError && (e.setupPending || e.network || fallbackCodes.includes(e.code))) {
          // Supabase cannot vouch for this sign-in yet (setup SQL not run,
          // offline, email unconfirmed, or the account predates Supabase):
          // fall back to the server-verified ShizPOS account, and say so
          // plainly. A wrong password is still rejected — by the server
          // check below.
          const account = await api.loginAccount({ email: email.trim(), password });
          return {
            account,
            viaSupabase: false,
            notice: e.setupPending
              ? "Supabase tables are not created yet — the one-time setup SQL still has to be run in the Supabase dashboard (Settings → Supabase shows it). You were signed in with your server-verified ShizPOS account meanwhile; nothing is lost."
              : e.network
                ? "Supabase could not be reached (you may be offline), so you were signed in with your server-verified ShizPOS account. Data will sync to Supabase when the connection returns."
                : e.code === "email_not_confirmed"
                  ? "Your Supabase account email is not confirmed yet, so you were signed in with your server-verified ShizPOS account. Click the confirmation link Supabase emailed you, then sign in again to switch over to Supabase."
                  : "This account is not in Supabase Auth yet, so you were signed in with your server-verified ShizPOS account. Register with the same email from the Register tab to create the Supabase account.",
          };
        }
        throw e;
      }
    },
    onSuccess: (result) =>
      onSignIn(
        {
          role: permissionForRole(result.account.role),
          displayRole: result.account.role,
          email: result.account.email,
          name: result.account.name,
          uid: result.uid,
          viaSupabase: result.viaSupabase,
          notice: result.notice,
        },
        remember,
      ),
    onError: (e) => setSignError(e instanceof Error ? e.message : "Sign-in failed. Please try again."),
  });

  const pinLogin = useMutation({
    mutationFn: async () => {
      return api.staffPinLogin({ pin: pin.trim() });
    },
    onSuccess: (staff) =>
      onSignIn(
        {
          role: permissionForRole(staff.role),
          displayRole: staff.role,
          email: staff.email || `${staff.name} (staff PIN)`,
          name: staff.name,
        },
        false,
      ),
    onError: (e) => setPinError(e instanceof Error ? e.message : "That PIN did not match."),
  });

  const register = useMutation({
    mutationFn: async (): Promise<{
      account: { email: string; name: string; role: string };
      viaSupabase: boolean;
      uid?: string;
      notice?: string;
    }> => {
      const serverPayload = {
        email: regEmail.trim(),
        password: regPassword,
        name: ownerName.trim(),
        role: regRole as (typeof PLATFORM_ROLES)[number],
        restaurantName: restaurantName.trim(),
        phone: phone.trim(),
        country: country.trim(),
        city: city.trim(),
        address: address.trim(),
        plannedBranches: Math.max(1, parseInt(branches, 10) || 1),
      };
      try {
        const sb = await sbRegister({
          email: regEmail.trim(),
          password: regPassword,
          name: ownerName.trim(),
          role: regRole,
        });
        // Mirror the account + restaurant profile into the workspace server
        // (best effort) so every module works the same either way.
        await api.registerAccount(serverPayload).catch(() => null);
        return { account: sb.account, viaSupabase: true, uid: sb.auth.uid };
      } catch (e) {
        if (
          e instanceof SbError &&
          (e.setupPending || e.network || e.code === "EMAIL_CONFIRMATION_PENDING" || e.code === "signup_disabled")
        ) {
          const account = await api.registerAccount(serverPayload);
          return {
            account,
            viaSupabase: false,
            notice: e.setupPending
              ? "Your restaurant was registered with a server-verified ShizPOS account. The Supabase tables are not created yet — run the one-time setup SQL from Settings → Supabase in the dashboard, then sign in with this email to switch over."
              : e.code === "EMAIL_CONFIRMATION_PENDING"
                ? "Your Supabase account was created and a confirmation email is on its way — click its link, then sign in to switch over to Supabase. Meanwhile you are signed in with your server-verified ShizPOS account."
                : "Your restaurant was registered with a server-verified ShizPOS account because Supabase could not be reached. It will sync when the connection returns.",
          };
        }
        throw e;
      }
    },
    onSuccess: (result) =>
      onSignIn(
        {
          role: permissionForRole(result.account.role),
          displayRole: result.account.role,
          email: result.account.email,
          name: result.account.name,
          uid: result.uid,
          viaSupabase: result.viaSupabase,
          notice: result.notice,
        },
        true,
      ),
    onError: (e) => setRegError(e instanceof Error ? e.message : "Registration failed. Please try again."),
  });

  const handleForgot = async () => {
    setResetMsg(null);
    const target = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      setResetMsg({
        ok: false,
        text: "Enter your email address above first — Supabase sends the password-reset link to that email.",
      });
      return;
    }
    setResetBusy(true);
    try {
      await sbSendPasswordReset(target);
      setResetMsg({
        ok: true,
        text: `Password reset email sent by Supabase to ${target}. Open it and follow the link to choose a new password.`,
      });
    } catch (e) {
      if (e instanceof SbError && e.network) {
        setResetMsg({
          ok: false,
          text: "Supabase could not be reached, so the reset email was not sent. Check your connection and try again.",
        });
      } else {
        setResetMsg({
          ok: false,
          text: e instanceof Error ? e.message : "Password reset failed. Please try again.",
        });
      }
    } finally {
      setResetBusy(false);
    }
  };

  const submitSignIn = (event: FormEvent) => {
    event.preventDefault();
    setSignError("");
    setResetMsg(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setSignError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setSignError("Enter your password.");
      return;
    }
    signIn.mutate();
  };

  const submitPin = (event: FormEvent) => {
    event.preventDefault();
    setPinError("");
    if (!/^\d{4,8}$/.test(pin.trim())) {
      setPinError("Enter the 4–8 digit PIN from your staff profile.");
      return;
    }
    pinLogin.mutate();
  };

  const submitRegister = (event: FormEvent) => {
    event.preventDefault();
    setRegError("");
    if (!restaurantName.trim()) return setRegError("Enter your restaurant name.");
    if (!ownerName.trim()) return setRegError("Enter the owner name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) return setRegError("Enter a valid email address.");
    if (regPassword.length < 6) return setRegError("Password must be at least 6 characters.");
    register.mutate();
  };

  const tabBtn = (id: Tab, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`flex-1 rounded-full px-3 py-2 text-sm font-bold ${
        tab === id ? "text-white" : "text-[#0a2540]"
      }`}
      style={tab === id ? { backgroundColor: GREEN } : undefined}
    >
      {label}
    </button>
  );

  return (
    <div className="relative min-h-screen overflow-hidden bg-white" style={{ color: NAVY, colorScheme: "light" }}>
      {/* Green corner curves, as in the reference. */}
      <svg className="pointer-events-none absolute -left-24 -top-24 h-64 w-64" viewBox="0 0 200 200" aria-hidden>
        <path d="M0 0h200c-40 10-70 30-95 60C70 100 30 130 0 140V0z" fill={GREEN} opacity="0.9" />
        <path d="M0 0h170c-30 12-55 30-75 55C65 90 30 112 0 118V0z" fill="#0b7a3b" opacity="0.55" />
      </svg>
      <svg className="pointer-events-none absolute -bottom-28 -right-28 h-72 w-72" viewBox="0 0 200 200" aria-hidden>
        <path d="M200 200H0c40-10 70-30 95-60 35-40 75-70 105-80v140z" fill={GREEN} opacity="0.9" />
        <path d="M200 200H30c30-12 55-30 75-55 30-35 65-62 95-73v128z" fill="#0b7a3b" opacity="0.55" />
      </svg>

      <div className="relative mx-auto w-full max-w-xl px-4 pb-10">
        <img
          src={heroUrl}
          alt="ShizPOS — Restaurant ERP & QR Table Ordering: a table QR stand, the ShizPOS dashboard tablet, and a ShizPOS receipt printer"
          className="w-full pt-2"
        />

        <h1 className="mt-1 text-center text-4xl font-extrabold tracking-tight sm:text-5xl">
          Welcome <span style={{ color: GREEN }}>Back</span>
        </h1>
        <p className="mt-2 text-center text-base font-medium text-slate-600">
          Sign in to manage your restaurant with ShizPOS.
        </p>

        <div className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_50px_-20px_rgba(10,37,64,0.35)]">
          <div className="flex gap-1 rounded-full bg-slate-100 p-1" role="group" aria-label="Sign-in options">
            {tabBtn("signin", "Sign In")}
            {tabBtn("pin", "Staff PIN")}
            {tabBtn("register", "Register")}
          </div>

          {tab === "signin" && (
            <form onSubmit={submitSignIn} className="mt-4">
              <p className="text-sm text-slate-500">
                Sign-in runs through Supabase Auth, and your role comes from your account record in Supabase
                (shizpos_accounts) — never picked here. Until the Supabase setup is verified, or if Supabase is
                unreachable, the server-verified ShizPOS account is used and the screen says so. New restaurant?
                Use the Register tab. Staff without an account sign in with their PIN.
              </p>
              <label className={labelCls} htmlFor="login-email">
                <Mail size={17} aria-hidden /> Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  {...FIELDS.loginAccount.email}
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@restaurant.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                />
              </div>

              <label className={labelCls} htmlFor="login-password">
                <Lock size={17} aria-hidden /> Password
              </label>
              <div className="relative mt-1.5">
                <Lock size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  {...FIELDS.loginAccount.password}
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-11 text-base outline-none focus:border-[#0e9f4e] focus:ring-2 focus:ring-[#0e9f4e]/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-slate-500"
                >
                  {showPassword ? <Eye size={19} aria-hidden /> : <EyeOff size={19} aria-hidden />}
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 py-1 font-medium" htmlFor="remember-me">
                  <input
                    id="remember-me"
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-5 w-5 rounded accent-[#0e9f4e]"
                  />
                  Remember Me
                </label>
                <button
                  type="button"
                  onClick={() => void handleForgot()}
                  disabled={resetBusy}
                  className="py-1 font-semibold disabled:opacity-60"
                  style={{ color: GREEN }}
                >
                  {resetBusy ? "Sending…" : "Forgot Password?"}
                </button>
              </div>
              {resetMsg && (
                <p
                  role="status"
                  className={`mt-1 rounded-xl px-3 py-2 text-sm font-medium ${
                    resetMsg.ok ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {resetMsg.text}
                </p>
              )}
              {signError && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                  {signError}
                </p>
              )}

              <button
                type="submit"
                disabled={signIn.isPending}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-lg font-bold text-white shadow-[0_10px_25px_-10px_rgba(14,159,78,0.8)] disabled:opacity-60"
                style={{ backgroundColor: GREEN }}
              >
                {signIn.isPending ? "Signing in…" : <>Sign In <ArrowRight size={21} aria-hidden /></>}
              </button>

            </form>
          )}

          {tab === "pin" && (
            <form onSubmit={submitPin} className="mt-4">
              <p className="text-sm text-slate-500">
                Kitchen, waiter, cashier and inventory staff sign in with the PIN on their staff profile
                (Staff Management). The server checks the PIN and opens only that role's modules.
              </p>
              <label className={labelCls} htmlFor="login-pin">
                <KeyRound size={17} aria-hidden /> Staff PIN
              </label>
              <input
                {...FIELDS.staffPinLogin.pin}
                id="login-pin"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 1234"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-center text-2xl font-bold tracking-[0.4em] outline-none focus:border-[#0e9f4e] focus:ring-2 focus:ring-[#0e9f4e]/30"
              />
              {pinError && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                  {pinError}
                </p>
              )}
              <button
                type="submit"
                disabled={pinLogin.isPending}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-lg font-bold text-white shadow-[0_10px_25px_-10px_rgba(14,159,78,0.8)] disabled:opacity-60"
                style={{ backgroundColor: GREEN }}
              >
                {pinLogin.isPending ? "Checking PIN…" : <>Sign In with PIN <ArrowRight size={21} aria-hidden /></>}
              </button>
            </form>
          )}

          {tab === "register" && (
            <form onSubmit={submitRegister} className="mt-4">
              <p className="flex items-center gap-2 font-bold">
                <UserPlus size={18} aria-hidden style={{ color: GREEN }} /> Register your restaurant
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Creates your Supabase account — your role is stored in Supabase (shizpos_accounts) — plus your
                restaurant profile. Supabase emails a confirmation link for new accounts; until it is clicked
                (or while the one-time setup SQL is pending) a server-verified ShizPOS account is used instead
                and the screen says so. You can add tables, menu and branches right after signing in.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-restaurant">Restaurant Name</label>
                  <input {...FIELDS.registerAccount.restaurantName} id="reg-restaurant" value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} placeholder="e.g. Lahore Darbar" className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-owner">Owner Name</label>
                  <input {...FIELDS.registerAccount.name} id="reg-owner" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Your full name" className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-email">Email</label>
                  <input {...FIELDS.registerAccount.email} id="reg-email" type="email" autoComplete="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="owner@restaurant.com" className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-password">Password (min 6 characters)</label>
                  <input {...FIELDS.registerAccount.password} id="reg-password" type="password" autoComplete="new-password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="Choose a password" className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-phone">Phone Number</label>
                  <input {...FIELDS.registerAccount.phone} id="reg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-role">Your Role</label>
                  <select id="reg-role" value={regRole} onChange={(e) => setRegRole(e.target.value)} className={plainInputCls}>
                    {PLATFORM_ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-country">Country</label>
                  <input {...FIELDS.registerAccount.country} id="reg-country" value={country} onChange={(e) => setCountry(e.target.value)} className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-city">City</label>
                  <input {...FIELDS.registerAccount.city} id="reg-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Nawabshah" className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-branches">Number of Branches</label>
                  <input {...FIELDS.registerAccount.plannedBranches} id="reg-branches" type="number" value={branches} onChange={(e) => setBranches(e.target.value)} className={plainInputCls} />
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="reg-address">Business Address</label>
                  <input {...FIELDS.registerAccount.address} id="reg-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, area" className={plainInputCls} />
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-500">
                Restaurant logo: add it after signing in, in Settings → Restaurant profile.
              </p>
              {regError && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                  {regError}
                </p>
              )}
              <button
                type="submit"
                disabled={register.isPending}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-lg font-bold text-white shadow-[0_10px_25px_-10px_rgba(14,159,78,0.8)] disabled:opacity-60"
                style={{ backgroundColor: GREEN }}
              >
                {register.isPending ? "Creating account…" : <>Create Account &amp; Open Dashboard <ArrowRight size={21} aria-hidden /></>}
              </button>
            </form>
          )}
        </div>

        <p className="mx-auto mt-4 flex w-fit items-center gap-2 rounded-full bg-[#e7f6ec] px-4 py-2 text-sm font-semibold">
          <ShieldCheck size={17} aria-hidden style={{ color: GREEN }} />
          Secure Access <span aria-hidden>•</span>{" "}
          {sbStatus === "checking" && "Checking Supabase…"}
          {sbStatus === "ready" && "Powered by Supabase"}
          {sbStatus === "setup-pending" && "Supabase connected — one-time setup SQL still pending"}
          {sbStatus === "offline" && "Supabase offline — local sign-in available"}
        </p>

        <ul className="mt-5 flex flex-wrap justify-center gap-x-1 gap-y-4 rounded-3xl border border-slate-200 bg-white px-2 py-4 shadow-sm" aria-label="ShizPOS features">
          {FEATURES.map(({ label, icon: Icon }) => (
            <li key={label} className="flex w-[13.5%] min-w-[68px] flex-col items-center gap-1.5 text-center">
              <Icon size={26} aria-hidden style={{ color: GREEN }} />
              <span className="text-[11px] font-semibold leading-tight text-slate-700">{label}</span>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-3xl bg-[#eef7f0] px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white" aria-hidden>
              <BuildingMark />
            </span>
            <div>
              <p className="font-extrabold">Multi-Branch Ready</p>
              <p className="max-w-[240px] text-sm leading-snug text-slate-600">
                Manage all your restaurant branches from one centralized dashboard.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function BuildingMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M14 9h5a1 1 0 0 1 1 1v11M2 21h20"
        stroke={GREEN}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7 7h2m-2 4h2m-2 4h2m4-8h2m-2 4h2" stroke={GREEN} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
