import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { verifySessionToken } from "@/lib/auth";
import { usingDefaultSecrets } from "@/lib/constants";
import { ensureReady } from "@/lib/ready";

export const metadata = { title: "Moderation", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection();
  await ensureReady();
  const jar = await cookies();
  if (!verifySessionToken(jar.get("ds_session")?.value)) redirect("/admin/login");
  const defaults = usingDefaultSecrets();
  const missing = [
    defaults.password ? "ADMIN_PASSWORD" : "",
    defaults.session ? "SESSION_SECRET" : "",
    defaults.pin ? "PIN_SALT" : "",
  ].filter(Boolean);
  return (
    <div className="admin">
      <aside className="admin-nav">
        <a className="brand" href="/admin">
          <img src="/brand/mark.svg" alt="" width={36} height={36} />
          <span>
            <strong>Downspout</strong>
            <em>Staff</em>
          </span>
        </a>
        <a href="/admin">Queue</a>
        <a href="/admin/reviews">Reviews</a>
        <a href="/admin/settings">Settings</a>
        <a href="/demo/widgets">Widget demo</a>
        <a href="/jobs">Public site</a>
        <form action="/api/admin/logout" method="post">
          <button className="ghost" type="submit" style={{ color: "white", borderColor: "transparent" }}>
            Log out
          </button>
        </form>
      </aside>
      <div className="admin-main">
        {missing.length ? (
          <div className="banner">
            Set {missing.join(", ")} before this site is on the public internet. The admin password falls back to the
            README default, and PIN_SALT should stay the same after launch so map pins do not move.
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
