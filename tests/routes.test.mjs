import assert from "node:assert/strict";
import { test } from "node:test";

const origin = process.env.ORYNTEL_TEST_URL ?? "http://localhost:3000";

for (const [path, heading] of [
  ["/", "Guest services and hotel operations"],
  ["/stay", "Open your stay"],
  ["/stay/demo-hotel", "Guest services"],
  ["/staff", "Staff workspace"],
  ["/dashboard", "Hotel dashboard"],
  ["/platform", "Platform admin"],
]) {
  test(path, async () => {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.ok((await response.text()).includes(heading));
  });
}

test("malformed property slugs return 404", async () => {
  const response = await fetch(origin + "/stay/invalid_slug");
  assert.equal(response.status, 404);
});

test("PWA manifest launches the guest stay", async () => {
  const response = await fetch(origin + "/manifest.webmanifest");
  assert.equal(response.status, 200);
  const manifest = await response.json();
  assert.equal(manifest.start_url, "/stay");
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons) {
    const asset = await fetch(origin + icon.src);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), /image\/png/);
  }
});

test("guest and staff can find the request workflow", async () => {
  const [guest, staff] = await Promise.all([
    fetch(origin + "/stay/demo-hotel"),
    fetch(origin + "/staff"),
  ]);
  assert.match(await guest.text(), /Guest services/);
  assert.match(await staff.text(), /inbox-heading/);
});

test("hotel dashboard renders its connection state", async () => {
  const response = await fetch(origin + "/dashboard");
  assert.match(await response.text(), /awaiting a database connection|Checking your session/);
});
