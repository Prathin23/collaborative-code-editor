import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import { MonacoBinding } from "y-monaco";
import { Session, colors } from "./session";
import { trace, Frame } from "./debug";

(self as any).MonacoEnvironment = { getWorker: () => new Worker("/worker.js") };
const query = new URLSearchParams(location.search);
const file = query.get("file") || "ledger.js";
const room =
  /^[a-zA-Z0-9_.-]{1,64}$/.test(file) && ![".", ".."].includes(file)
    ? file
    : "ledger.js";
const api = "/api/rooms/" + room + "/versions";
const example = `// Calculate the remaining balance
let balance = 1200;
const payment = 275;
const refund = 40;
balance = balance - payment;
balance = balance + refund;
console.log(balance);
`;
const savedName =
  localStorage.getItem("name") || "Guest " + Math.floor(Math.random() * 1000);
type Version = { id: number; created: string; author: string };
function App() {
  const host = useRef<HTMLDivElement>(null),
    editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [status, notify] = useState("Connecting"),
    [name, rename] = useState(savedName),
    [error, warn] = useState("");
  const [paused, pause] = useState(false),
    [source, setSource] = useState(""),
    [participants, peers] = useState<[number, string][]>([]);
  const [step, move] = useState(-1),
    [versions, history] = useState<Version[]>([]),
    [tab, choose] = useState("Debug");
  const [session] = useState(() => new Session(room, notify));
  const { text, doc, awareness, shared } = session;
  const decoration = useRef<monaco.editor.IEditorDecorationsCollection | null>(
    null,
  );
  const [breaks, toggle] = useState<number[]>([]);
  useEffect(() => {
    const ed = monaco.editor.create(host.current!, {
      language: "javascript",
      theme: "vs-dark",
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 16,
      lineHeight: 27,
      glyphMargin: true,
      scrollBeyondLastLine: false,
      padding: { top: 20 },
      wordWrap: "on",
      ariaLabel: "Source editor",
      fontFamily: "Consolas, monospace",
    });
    editor.current = ed;
    decoration.current = ed.createDecorationsCollection();
    new MonacoBinding(text, ed.getModel()!, new Set([ed]), awareness);
    const sync = () => {
      setSource(text.toString());
      move(shared.get("step") ?? -1);
      toggle(
        [...shared.keys()]
          .filter((k) => k.startsWith("bp:") && shared.get(k))
          .map((k) => +k.slice(3)),
      );
    };
    doc.on("afterTransaction", sync);
    sync();
    const people = () =>
      peers(
        [...awareness.getStates()]
          .filter(([id]) => Number.isSafeInteger(id))
          .sort(([a], [b]) => a - b)
          .map(([id, s]) => [id, String(s.name || "Guest").slice(0, 30)]),
      );
    awareness.on("change", people);
    people();
    ed.onMouseDown((e) => {
      if (
        e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
        e.target.position
      ) {
        const k = "bp:" + e.target.position.lineNumber;
        shared.set(k, shared.get(k) ? 0 : 1);
      }
    });
  }, []);
  useEffect(() => {
    awareness.setLocalStateField("name", name);
    localStorage.setItem("name", name);
  }, [name]);
  useEffect(() => {
    if (status !== "Connected") return;
    const fetchVersions = () =>
      fetch(api)
        .then((r) => r.json())
        .then(history)
        .catch(() => {});
    fetchVersions();
    const t = setInterval(fetchVersions, 3500);
    return () => clearInterval(t);
  }, [status]);
  let frames: Frame[] = [],
    problem = "";
  try {
    frames = trace(source);
  } catch (e) {
    problem = (e as Error).message;
  }
  const frame = frames[step];
  useEffect(() => {
    const marks: monaco.editor.IModelDeltaDecoration[] = breaks.map((n) => ({
      range: new monaco.Range(n, 1, n, 1),
      options: { glyphMarginClassName: "bp" },
    }));
    if (frame)
      marks.push({
        range: new monaco.Range(frame.line, 1, frame.line, 1),
        options: { isWholeLine: true, className: "executing" },
      });
    decoration.current?.set(marks);
  }, [step, source, breaks]);
  function replace(code: string) {
    doc.transact(() => {
      text.delete(0, text.length);
      text.insert(0, code);
      shared.set("step", -1);
    });
  }
  async function save() {
    const r = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ author: name, text: source }),
    });
    if (!r.ok) throw Error("Unable to save this version");
    history(await (await fetch(api)).json());
    choose("History");
  }
  async function restore(id: number) {
    const r = await fetch(api + "/" + id);
    if (!r.ok) throw Error("Version unavailable");
    const version = await r.json();
    await save();
    replace(version.text);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([text.toString()], { type: "text/plain" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = room;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function run() {
    let next = step + 1;
    while (next < frames.length - 1 && !breaks.includes(frames[next].line))
      next++;
    shared.set("step", Math.min(next, frames.length - 1));
  }
  return (
    <>
      <style>
        {participants
          .map(
            ([id], index) =>
              ".yRemoteSelectionHead-" +
              id +
              "{border-color:" +
              colors[index % colors.length] +
              "!important}.yRemoteSelection-" +
              id +
              "{background:" +
              colors[index % colors.length] +
              "44}",
          )
          .join("")}
      </style>
      <header>
        <div>
          <i>⌘</i>Tandem <span>Collaborative workspace</span>
          <em className={status === "Connected" ? "" : "bad"}>{status}</em>
          <input
            aria-label="Your name"
            maxLength={30}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <button
            onClick={() => {
              session.pause(!paused);
              pause(!paused);
            }}
          >
            {paused ? "Reconnect" : "Go offline"}
          </button>
        </div>
      </header>
      <main>
        <nav>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              location.search =
                "?file=" + encodeURIComponent(String(f.get("file")));
            }}
          >
            <input
              name="file"
              aria-label="File name"
              pattern="[a-zA-Z0-9._\-]{1,64}"
              defaultValue={room}
            />
            <button>Open</button>
          </form>
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(location.href)
                .then(() => warn("Room link copied"))
                .catch(() => warn(location.href))
            }
          >
            Copy link
          </button>
          <button onClick={download}>Download</button>
          <button
            className="primary"
            disabled={status !== "Connected"}
            onClick={() => save().catch((e) => warn(e.message))}
          >
            Save version
          </button>
        </nav>
        {error && <p onClick={() => warn("")}>{error} ×</p>}
        <div className="workspace">
          <div className="pane">
            <div className="file">
              <b>JS</b> {room}
              {!source && (
                <button
                  disabled={status === "Connecting"}
                  onClick={() => replace(example)}
                >
                  Load example
                </button>
              )}
            </div>
            <div ref={host} className="editor" />
            <footer>
              <span>{source.length} characters</span>
              <span>JavaScript · UTF-8</span>
            </footer>
          </div>
          <aside>
            <small>In this room · {participants.length}</small>
            <div className="people">
              {participants.map(([id, n], index) => (
                <span key={id} style={{ color: colors[index % colors.length] }}>
                  ● {n}
                  {id === doc.clientID ? " (you)" : ""}
                </span>
              ))}
            </div>
            <div className="tabs">
              {["Debug", "History"].map((t) => (
                <button
                  key={t}
                  className={t === tab ? "current" : ""}
                  onClick={() => choose(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {tab === "Debug" ? (
              <>
                <div className="controls">
                  <button disabled={!frames.length} onClick={run}>
                    ▶ Run
                  </button>
                  <button
                    disabled={step + 1 >= frames.length}
                    onClick={() => shared.set("step", step + 1)}
                  >
                    Step ↷
                  </button>
                  <button onClick={() => shared.set("step", -1)}>Reset</button>
                </div>
                <p>
                  {frame
                    ? "After line " + frame.line
                    : problem ||
                      "Click the left gutter to set a shared breakpoint."}
                </p>
                <small>Variables</small>
                {frame ? (
                  Object.entries(frame.vars).map(([k, v]) => (
                    <div key={k} className="variable">
                      <code>{k}</code>
                      <b>{v}</b>
                    </div>
                  ))
                ) : (
                  <p>Step through a numeric script.</p>
                )}
                <small>Console</small>
                <pre>{frame?.output.join("\n") || "›"}</pre>
                <p>
                  Shared trace supports numeric variables, arithmetic and
                  console.log. Source stays in the browser for evaluation.
                </p>
              </>
            ) : (
              <>
                <p>Restoring saves a copy of the current text first.</p>
                {versions.map((v) => (
                  <div className="revision" key={v.id}>
                    <strong>
                      v{v.id} · {v.author}
                    </strong>
                    <p>{new Date(v.created).toLocaleString()}</p>
                    <button
                      disabled={status !== "Connected"}
                      onClick={() =>
                        restore(v.id).catch((e) => warn(e.message))
                      }
                    >
                      Restore v{v.id}
                    </button>
                  </div>
                ))}
              </>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
