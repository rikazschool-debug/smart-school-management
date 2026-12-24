import { createFixture, custody, must, admin, dir } from "./wafeq-four-fixture";
import { TestRun } from "./lib/test-run";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
const file = "/tmp/browser/wafeq-four-ui/fixture.json";
if (process.argv.includes("teardown")) {
  if (existsSync(file)) {
    const f = JSON.parse(readFileSync(file, "utf8")),
      run = new TestRun(admin, "wafeq-four-ui");
    run.addSchool(f.school);
    for (const id of f.users) run.addUser(id);
    for (const c of await must(admin.from("wf_connections").select("id").eq("org_id", f.org)))
      await must(
        admin.rpc("_wf_clear_credentials", {
          _actor: f.owner,
          _connection: c.id,
        }),
      );
    await run.deleteNotifications();
    await run.purgeOrg(f.org);
    for (const id of f.users) await must(admin.auth.admin.deleteUser(id));
    console.log("UI fixture retired");
  }
} else {
  const f = await createFixture("browser-new-source"),
    c = await custody(f, 25),
    session = await f.owner.client.auth.getSession();
  writeFileSync(
    file,
    JSON.stringify({
      org: f.org,
      school: f.school,
      connection: f.connection,
      owner: f.owner.id,
      users: f.actors.map((a) => a.id),
      move: c.move,
      session: session.data.session,
    }),
  );
  console.log("UI fixture ready");
}
