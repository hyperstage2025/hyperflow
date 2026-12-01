// Minimal Chrome DevTools Protocol client with no installed packages.
// Talks to a Chrome/Edge started with --remote-debugging-port on this PC (127.0.0.1 only).
const http = require("http");
const crypto = require("crypto");
const { EventEmitter } = require("events");

function getJson(port, p) {
  return new Promise((ok, bad) => {
    const req = http.get({ host: "127.0.0.1", port, path: p, timeout: 3000 }, (res) => {
      let s = ""; res.setEncoding("utf8");
      res.on("data", (d) => (s += d));
      res.on("end", () => { try { ok(JSON.parse(s)); } catch (e) { bad(e); } });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", bad);
  });
}

// ---- tiny WebSocket client (RFC 6455, client side) ----
class WS extends EventEmitter {
  static connect(wsUrl) {
    return new Promise((ok, bad) => {
      const u = new URL(wsUrl);
      const key = crypto.randomBytes(16).toString("base64");
      const req = http.request({
        host: u.hostname, port: u.port, path: u.pathname + u.search,
        headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": key, "Sec-WebSocket-Version": "13" },
      });
      req.on("upgrade", (res, socket, head) => {
        const expect = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
        if (res.headers["sec-websocket-accept"] !== expect) { socket.destroy(); return bad(new Error("websocket handshake failed")); }
        const ws = new WS(socket);
        if (head && head.length) ws._onData(head);
        ok(ws);
      });
      req.on("response", (res) => bad(new Error("websocket refused: HTTP " + res.statusCode)));
      req.on("error", bad);
      req.end();
    });
  }
  constructor(socket) {
    super();
    this.socket = socket; this.buf = Buffer.alloc(0); this.frags = []; this.closed = false;
    socket.setNoDelay(true);
    socket.on("data", (d) => this._onData(d));
    const end = () => { if (!this.closed) { this.closed = true; this.emit("close"); } };
    socket.on("close", end); socket.on("end", end); socket.on("error", end);
  }
  _onData(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      const mask = masked ? b.slice(off, off + 4) : null;
      if (masked) off += 4;
      if (b.length < off + len) return;
      let payload = b.slice(off, off + len);
      if (mask) { payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]; }
      this.buf = b.slice(off + len);
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this._send(0xa, payload); continue; }
      if (op === 0xa) continue;
      if (op === 0x1 || op === 0x2 || op === 0x0) {
        this.frags.push(payload);
        if (fin) { const msg = Buffer.concat(this.frags).toString("utf8"); this.frags = []; this.emit("message", msg); }
      }
    }
  }
  _send(op, data) {
    if (this.closed) throw new Error("브라우저 연결이 끊어졌습니다");
    const len = data.length;
    let header;
    if (len < 126) { header = Buffer.alloc(2); header[1] = 0x80 | len; }
    else if (len < 65536) { header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(len, 2); }
    else { header = Buffer.alloc(10); header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(len), 2); }
    header[0] = 0x80 | op;
    const mask = crypto.randomBytes(4);
    const body = Buffer.from(data);
    for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
    this.socket.write(Buffer.concat([header, mask, body]));
  }
  send(text) { this._send(0x1, Buffer.from(text, "utf8")); }
  close() { if (!this.closed) { this.closed = true; try { this.socket.end(); } catch {} this.emit("close"); } }
}

// ---- CDP over one browser-level connection; pages are reached through flattened sessions ----
class CDP extends EventEmitter {
  static async connect(port) {
    const ver = await getJson(port, "/json/version");
    const ws = await WS.connect(ver.webSocketDebuggerUrl);
    return new CDP(ws, ver);
  }
  constructor(ws, version) {
    super();
    this.ws = ws; this.version = version; this.id = 0; this.pending = new Map();
    ws.on("message", (m) => {
      let msg; try { msg = JSON.parse(m); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) p.bad(new Error(msg.error.message + (msg.error.data ? " " + msg.error.data : ""))); else p.ok(msg.result);
      } else if (msg.method) {
        this.emit("event", msg);
        this.emit(msg.method, msg.params, msg.sessionId);
      }
    });
    ws.on("close", () => {
      for (const p of this.pending.values()) p.bad(new Error("브라우저 연결이 끊어졌습니다"));
      this.pending.clear(); this.emit("close");
    });
  }
  get closed() { return this.ws.closed; }
  send(method, params, sessionId, timeoutMs) {
    const id = ++this.id;
    const msg = { id, method, params: params || {} };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((ok, bad) => {
      const t = setTimeout(() => { this.pending.delete(id); bad(new Error("브라우저 응답 없음: " + method)); }, timeoutMs || 60000);
      this.pending.set(id, { ok: (r) => { clearTimeout(t); ok(r); }, bad: (e) => { clearTimeout(t); bad(e); } });
      try { this.ws.send(JSON.stringify(msg)); } catch (e) { clearTimeout(t); this.pending.delete(id); bad(e); }
    });
  }
  // resolves with the params of the first matching event
  waitFor(method, pred, timeoutMs) {
    return new Promise((ok, bad) => {
      const fn = (params, sid) => { if (!pred || pred(params, sid)) { clearTimeout(t); this.off(method, fn); ok(params); } };
      const t = setTimeout(() => { this.off(method, fn); bad(new Error("시간 초과: " + method)); }, timeoutMs || 30000);
      this.on(method, fn);
    });
  }
  close() { this.ws.close(); }
}

module.exports = { CDP, WS, getJson };
