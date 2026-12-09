// Starting audio from a tap that then waits on the microphone prompt.
//
// Browsers only let an AudioContext start (or resume) close to a user
// gesture. On a fresh Android install the system microphone prompt sits
// between the tap and the moment getUserMedia resolves, and can easily
// outlast the browser's activation window. So the context is created and
// resume() is called synchronously inside the tap, before anything is
// awaited, and only the result is awaited afterwards. If the context still
// never runs, `waitUntilRunning` gives up after a bounded time so the caller
// can ask the user to tap again instead of waiting forever.

/** How long to wait for a context to report "running" once the microphone is ready. */
export const AUDIO_START_TIMEOUT_MS = 4000;

export class AudioStartTimeoutError extends Error {
  constructor() {
    super("The audio output did not start.");
    this.name = "AudioStartTimeoutError";
  }
}

type ContextLike = Pick<AudioContext, "state" | "resume">;

export type PrimedAudio<C extends ContextLike> = {
  context: C;
  /** True when `context` was created by this call rather than reused. */
  created: boolean;
  /** Settles when the resume() issued inside the gesture settles. Never rejects. */
  resumed: Promise<void>;
};

/**
 * Call synchronously in the tap handler, before the first `await`. Reuses
 * `existing` unless it is missing or closed, and starts resuming it while
 * the gesture still counts.
 */
export function primeAudioContext<C extends ContextLike>(existing: C | null, create: () => C): PrimedAudio<C> {
  const reuse = existing !== null && existing.state !== "closed";
  const context = reuse ? existing : create();
  let resumed: Promise<void>;
  if (context.state === "running") {
    resumed = Promise.resolve();
  } else {
    try {
      resumed = Promise.resolve(context.resume()).then(() => undefined, () => undefined);
    } catch {
      resumed = Promise.resolve();
    }
  }
  return { context, created: !reuse, resumed };
}

/**
 * Resolves once `primed.context` is running. Tries one more resume() after
 * the gesture's own one settles (harmless where the browser allows it), and
 * rejects with AudioStartTimeoutError if the context is still not running
 * after `timeoutMs`.
 */
export function waitUntilRunning<C extends ContextLike>(primed: PrimedAudio<C>, timeoutMs = AUDIO_START_TIMEOUT_MS): Promise<void> {
  const { context } = primed;
  if (context.state === "running") return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (ok) resolve();
      else reject(new AudioStartTimeoutError());
    };
    const timer = setTimeout(() => finish(context.state === "running"), timeoutMs);
    void primed.resumed
      .then(() => {
        if (context.state === "running" || context.state === "closed") return undefined;
        return context.resume();
      })
      .then(
        () => { if (context.state === "running") finish(true); },
        () => undefined, // the timeout reports the failure
      );
  });
}
