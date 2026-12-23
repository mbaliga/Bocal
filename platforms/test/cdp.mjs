// A few calls of the Chrome DevTools protocol over Node's own WebSocket. The
// apps under test are the shipped ones: QtWebEngine and WebView2 open this
// port only when an environment variable asks for it.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function attach(port, matches, ms = 60000) {
  const end = Date.now() + ms;
  let target;
  for (;;) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((item) => item.type === "page" && matches(item.url));
      if (target) break;
    } catch { /* not up yet */ }
    if (Date.now() > end) throw new Error(`no page to test on port ${port} after ${ms} ms`);
    await wait(250);
  }
  console.log(`found ${target.url}`);
  // The address the list gives may name another host or drop the port.
  const socket = new WebSocket(`ws://127.0.0.1:${port}${new URL(target.webSocketDebuggerUrl).pathname}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("the test port refused the connection")); });
  let next = 0;
  const calls = new Map();
  const problems = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = calls.get(message.id);
      calls.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      problems.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    }
  };
  socket.onclose = () => { for (const { reject } of calls.values()) reject(new Error("the app closed the test connection")); };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    next += 1;
    const late = setTimeout(() => reject(new Error(`the app gave no answer to ${method} in 90 s`)), 90000);
    calls.set(next, { resolve: (value) => { clearTimeout(late); resolve(value); }, reject: (error) => { clearTimeout(late); reject(error); } });
    socket.send(JSON.stringify({ id: next, method, params }));
  });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send("Runtime.enable");
  // The list names the address a window is on its way to. Until it is there,
  // anything put in the page goes with the empty page it replaces.
  for (;;) {
    const [address, state] = await run("[location.href, document.readyState]").catch(() => ["", ""]);
    if (matches(address) && state === "complete") break;
    if (Date.now() > end) throw new Error(`the page did not load in ${ms} ms: ${address || "no answer"}, ${state}`);
    await wait(100);
  }
  return {
    problems,
    send,
    run,
    close: () => socket.close(),
    async tap({ x, y }) {
      const at = { x, y, button: "left", clickCount: 1 };
      await send("Input.dispatchMouseEvent", { ...at, type: "mousePressed" });
      await send("Input.dispatchMouseEvent", { ...at, type: "mouseReleased" });
    },
    async picture() {
      return Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64");
    },
  };
}
