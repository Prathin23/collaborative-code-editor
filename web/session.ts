import * as Y from "yjs";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import { IndexeddbPersistence } from "y-indexeddb";

function encode(update: Uint8Array) {
  let s = "";
  for (let i = 0; i < update.length; i += 8192)
    s += String.fromCharCode(...update.slice(i, i + 8192));
  return btoa(s);
}
const decode = (raw: string) =>
  Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
export const colors = ["#ffc780", "#67dbd2", "#cdabff", "#fa9db9", "#91bcff"];

export class Session {
  doc = new Y.Doc();
  text = this.doc.getText("source");
  shared = this.doc.getMap<number>("debug");
  awareness = new Awareness(this.doc);
  socket?: WebSocket;
  online = false;
  manual = false;
  private delay = 300;
  private timer?: number;
  private init = false;
  constructor(
    readonly room: string,
    readonly notify: (s: string) => void,
  ) {
    const store = new IndexeddbPersistence("tandem:" + room, this.doc);
    store.whenSynced.then(() => {
      this.init = true;
      this.connect();
    });
    this.doc.on("update", (bytes: Uint8Array, origin: unknown) => {
      if (origin !== "remote" && this.online) this.send("edit", bytes);
    });
    this.awareness.on(
      "update",
      ({ added, updated, removed }: any, origin: unknown) => {
        if (
          origin === "local" &&
          [...added, ...updated, ...removed].includes(this.doc.clientID)
        )
          this.presence();
      },
    );
    window.addEventListener("offline", () => {
      this.socket?.close();
      this.notify("Offline");
    });
    window.addEventListener("online", () => this.connect());
  }
  private send(type: string, bytes: Uint8Array) {
    if (this.socket?.readyState === 1)
      this.socket.send(JSON.stringify({ type, data: encode(bytes) }));
  }
  presence() {
    this.send(
      "presence",
      encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
    );
  }
  pause(flag: boolean) {
    this.manual = flag;
    if (flag) {
      this.socket?.close();
      this.notify("Offline");
    } else this.connect();
  }
  connect() {
    clearTimeout(this.timer);
    if (!this.init || this.manual || !navigator.onLine) {
      this.notify("Offline");
      return;
    }
    if (this.socket && this.socket.readyState <= 1) return;
    this.notify("Connecting");
    const socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/ws/" +
        this.room,
    );
    this.socket = socket;
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      const { type, data } = JSON.parse(event.data);
      if (type === "edit") Y.applyUpdate(this.doc, decode(data), "remote");
      if (type === "presence")
        applyAwarenessUpdate(this.awareness, decode(data), "remote");
      if (type === "join") this.presence();
      if (type === "ready") {
        this.delay = 300;
        this.online = true;
        this.send("edit", Y.encodeStateAsUpdate(this.doc));
        this.presence();
        this.notify("Connected");
      }
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.online = false;
      removeAwarenessStates(
        this.awareness,
        [...this.awareness.getStates().keys()].filter(
          (k) => k !== this.doc.clientID,
        ),
        "remote",
      );
      this.notify("Offline");
      if (!this.manual) {
        this.timer = window.setTimeout(() => this.connect(), this.delay);
        this.delay = Math.min(this.delay * 2, 5000);
      }
    };
  }
}
