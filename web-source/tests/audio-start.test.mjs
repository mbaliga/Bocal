import assert from "node:assert/strict";
import test from "node:test";
import { AudioStartTimeoutError, primeAudioContext, waitUntilRunning } from "../app/audio-start.ts";

// A fake context whose resume() only works when `allowed` is true at call time,
// the way a browser only lets audio start during a user gesture.
function fakeContext({ state = "suspended", allowed = true } = {}) {
  const ctx = {
    state,
    allowed,
    resumeCalls: 0,
    resume() {
      ctx.resumeCalls += 1;
      if (!ctx.allowed) return new Promise(() => undefined);
      ctx.state = "running";
      return Promise.resolve();
    },
  };
  return ctx;
}

test("priming resumes synchronously, before anything is awaited", () => {
  let created = null;
  const primed = primeAudioContext(null, () => (created = fakeContext()));
  assert.equal(primed.context, created);
  assert.equal(primed.created, true);
  assert.equal(created.resumeCalls, 1, "resume() must be called inside the tap");
  assert.equal(created.state, "running");
});

test("priming reuses an open context and replaces a closed one", () => {
  const open = fakeContext();
  const reused = primeAudioContext(open, () => assert.fail("must not create a new context"));
  assert.equal(reused.context, open);
  assert.equal(reused.created, false);
  assert.equal(open.resumeCalls, 1);

  const closed = fakeContext({ state: "closed" });
  const fresh = fakeContext();
  const replaced = primeAudioContext(closed, () => fresh);
  assert.equal(replaced.context, fresh);
  assert.equal(replaced.created, true);
  assert.equal(closed.resumeCalls, 0);
});

test("a running context is not resumed again", async () => {
  const running = fakeContext({ state: "running" });
  const primed = primeAudioContext(running, () => assert.fail("must not create"));
  assert.equal(running.resumeCalls, 0);
  await waitUntilRunning(primed, 50);
});

test("a context resumed inside the gesture runs after a slow permission prompt", async () => {
  const ctx = fakeContext({ allowed: true });
  const primed = primeAudioContext(null, () => ctx);
  ctx.allowed = false; // the gesture window has closed while the prompt was up
  await waitUntilRunning(primed, 50);
  assert.equal(ctx.state, "running");
});

test("a context that never runs times out with AudioStartTimeoutError", async () => {
  const ctx = fakeContext({ allowed: false });
  const primed = primeAudioContext(null, () => ctx);
  const started = Date.now();
  await assert.rejects(waitUntilRunning(primed, 60), AudioStartTimeoutError);
  assert.ok(Date.now() - started < 1000, "the wait must be bounded");
});

test("a resume() that throws does not escape priming", async () => {
  const ctx = { state: "suspended", resume() { throw new Error("boom"); } };
  const primed = primeAudioContext(null, () => ctx);
  await primed.resumed;
  await assert.rejects(waitUntilRunning(primed, 30), AudioStartTimeoutError);
});
