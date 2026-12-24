// Test-account pool. Imported first by every test script: auth.admin.createUser reuses a released
// pooled account (renamed to the requested email, new password) and deleteUser releases it back,
// so test runs stop creating and deleting hundreds of auth users. POOL_OFF=1 restores real calls.
import { GoTrueAdminApi } from "@supabase/auth-js";

const P = GoTrueAdminApi.prototype;
// Parallel suites can hit the Auth sign-in rate limit; retry with backoff instead of failing the run.
{
  const G = (await import("@supabase/auth-js")).GoTrueClient.prototype;
  if (!G.__retry) {
    G.__retry = true;
    const real = G.signInWithPassword;
    G.signInWithPassword = async function (creds: unknown) {
      for (let i = 0; ; i++) {
        const r = await real.call(this, creds);
        if (
          !(r.error && (r.error.status === 429 || r.error.code === "over_request_rate_limit")) ||
          i >= 12
        )
          return r;
        await new Promise((res) => setTimeout(res, 1500 * (i + 1) + Math.random() * 1000));
      }
    };
  }
}
if (!P.__pooled && process.env.POOL_OFF !== "1") {
  P.__pooled = true;
  const realCreate = P.createUser,
    realDelete = P.deleteUser;
  const RUN = crypto.randomUUID();
  let free: string[] | null = null;

  async function loadFree(api: unknown) {
    if (free) return free;
    free = [];
    for (let page = 1; ; page++) {
      const { data, error } = await api.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      for (const u of data.users)
        if (u.app_metadata?.pool === true && !u.app_metadata?.pool_run) free.push(u.id);
      if (data.users.length < 1000) break;
    }
    // random order: parallel runs rarely pick the same free account (see the re-check after claiming)
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [free[i], free[j]] = [free[j]!, free[i]!];
    }
    return free;
  }

  const rest = (api: unknown) => {
    const url = api.url.replace(/\/auth\/v1$/, "");
    const key =
      String(api.headers?.Authorization ?? "").replace(/^Bearer /, "") || api.headers?.apikey;
    return {
      url,
      h: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
    };
  };
  // atomic claim (unique user_id): two parallel runs can never hold the same pooled account
  async function claim(api: unknown, id: string) {
    const { url, h } = rest(api);
    const stale = new Date(Date.now() - 6 * 3600_000).toISOString();
    await fetch(`${url}/rest/v1/test_pool_claims?user_id=eq.${id}&at=lt.${stale}`, {
      method: "DELETE",
      headers: h,
    });
    const r = await fetch(`${url}/rest/v1/test_pool_claims?on_conflict=user_id`, {
      method: "POST",
      headers: {
        ...h,
        Prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify({ user_id: id, run: RUN }),
    });
    if (!r.ok) return false;
    const rows = (await r.json()) as unknown[];
    return rows.length === 1 && rows[0]?.run === RUN;
  }
  async function unclaim(api: unknown, id: string) {
    const { url, h } = rest(api);
    await fetch(`${url}/rest/v1/test_pool_claims?user_id=eq.${id}&run=eq.${RUN}`, {
      method: "DELETE",
      headers: h,
    });
  }

  P.createUser = async function (attrs: unknown) {
    const email = String(attrs?.email ?? "");
    if (!email.endsWith("@rikaz.test")) return realCreate.call(this, attrs); // only synthetic test accounts are pooled
    const ids = await loadFree(this);
    while (ids.length) {
      const id = ids.shift()!;
      if (!(await claim(this, id))) continue;
      {
        const { url, h } = rest(this);
        await fetch(`${url}/rest/v1/au_rate?user_id=eq.${id}`, {
          method: "DELETE",
          headers: h,
        });
      } // per-user daily delivery counters from an earlier run (as a real delete would cascade)
      const r = await this.updateUserById(id, {
        email,
        password: attrs.password,
        phone: attrs.phone,
        email_confirm: true,
        phone_confirm: attrs.phone_confirm,
        user_metadata: attrs.user_metadata ?? {},
        app_metadata: {
          ...(attrs.app_metadata ?? {}),
          pool: true,
          pool_run: RUN,
        },
      });
      if (r.error) continue;
      const check = await this.getUserById(id);
      if (check.data?.user?.app_metadata?.pool_run !== RUN) continue;
      // a parallel run may overwrite the same account just after us; wait and confirm we still own it
      await new Promise((res) => setTimeout(res, 400));
      const again = await this.getUserById(id);
      if (
        again.data?.user?.app_metadata?.pool_run === RUN &&
        (again.data?.user?.email ?? "").toLowerCase() === email.toLowerCase()
      ) {
        // updateUserById never refreshes the profile row, so a reused account would otherwise carry
        // the previous run's name into every audit actor this run writes (and a null one into «—»)
        const nm = String(attrs?.user_metadata?.full_name ?? "");
        const { url, h } = rest(this);
        await fetch(`${url}/rest/v1/profiles`, {
          method: "POST",
          headers: {
            ...h,
            "content-type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal",
          },
          body: JSON.stringify({ id, full_name: nm }),
        });
        return r; // claimed by this run
      }
    }
    return realCreate.call(this, {
      ...attrs,
      app_metadata: {
        ...(attrs.app_metadata ?? {}),
        pool: true,
        pool_run: RUN,
      },
    });
  };

  P.deleteUser = async function (id: string, soft?: boolean) {
    const g = await this.getUserById(id);
    const u = g.data?.user;
    if (!u?.app_metadata?.pool) return realDelete.call(this, id, soft);
    // release: drop the links a real delete would cascade, then park the account under a neutral name
    const url = this.url.replace(/\/auth\/v1$/, "");
    const key =
      String(this.headers?.Authorization ?? "").replace(/^Bearer /, "") || this.headers?.apikey;
    const h = { apikey: key, Authorization: `Bearer ${key}` };
    for (const t of [
      "memberships",
      "platform_admins",
      "account_setup",
      "staff_logins",
      "otp_sends",
      "hr_login_pending",
      "au_rate",
    ])
      await fetch(`${url}/rest/v1/${t}?user_id=eq.${id}`, {
        method: "DELETE",
        headers: h,
      });
    // unlink people records too, so the next run that reuses this login does not inherit children/classes of an older run
    for (const t of ["guardians", "students", "teachers"])
      await fetch(`${url}/rest/v1/${t}?user_id=eq.${id}`, {
        method: "PATCH",
        headers: { ...h, "content-type": "application/json" },
        body: JSON.stringify({ user_id: null }),
      });
    // park the account with no name, so the next run cannot inherit this run's actor names
    await fetch(`${url}/rest/v1/profiles?id=eq.${id}`, {
      method: "PATCH",
      headers: { ...h, "content-type": "application/json" },
      body: JSON.stringify({ full_name: "" }),
    });
    const r = await this.updateUserById(id, {
      email: `pool-${id.slice(0, 8)}@rikaz.test`,
      phone: "",
      password: crypto.randomUUID(),
      user_metadata: {},
      app_metadata: { pool: true, pool_run: null },
    });
    await unclaim(this, id);
    if (r.error) return realDelete.call(this, id, soft);
    return { data: { user: r.data.user }, error: null };
  };
}
