import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff sign in", robots: { index: false, follow: false } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const jar = await cookies();
  if (verifySessionToken(jar.get("ds_session")?.value)) redirect("/admin");
  const params = await searchParams;
  return (
    <main className="login-screen">
      <form className="login-card" method="post" action="/api/admin/login">
        <a className="brand" href="/">
          <span className="mark" aria-hidden="true" />
          <span>
            <strong>Downspout</strong>
            <em>Services</em>
          </span>
        </a>
        <h1>Staff sign in</h1>
        <p className="help">Review Housecall Pro jobs before they appear on the public site.</p>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        {params.error === "1" ? <p className="error">That password is not correct.</p> : null}
        {params.error === "rate" ? <p className="error">Too many attempts. Wait a few minutes and try again.</p> : null}
        <div className="actions">
          <button className="primary" type="submit">
            Sign in
          </button>
        </div>
      </form>
    </main>
  );
}
