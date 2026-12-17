import { toast } from "vue3-toastify"
import { t } from "@/plugins/i18n"
import { useBoardStore } from "@/store/board"
import { useWorkspaceStore } from "@/store/workspace"
import { appPath } from "@/engine/board-paths"
import BoardProtocol from "./base"

const LARGE_FILE_THRESHOLD = 256 * 1024
const UPLOAD_CHUNK_SIZE    = 256 * 1024
const SYS_LINE_PREFIX      = "\r\n>>> System: "
const SYS_LINE_RE          = /^\r\n>>> System: (.+)\r\n$/s
// Registry of IDE-managed scripts on the board. Stores
// {name: {version, hash}} so subsequent connects can skip the
// upload entirely when nothing's changed since last time.
const SCRIPT_REGISTRY_PATH = "/root/.kbmai_scripts.json"

// How long to wait for the board's shell to answer. A board on the USB
// cable answers in well under a second. When none is plugged in, nothing
// answers at its address and the browser would wait for the system to give
// up: 75 s on macOS, all that time showing "connecting".
const OPEN_TIMEOUT_MS = 5000

/**
 * MaixCAM / CV181x transport over wss:// to an on-device PTY shell
 * (`boards/kidbright-mai-plus/scripts/ws_shell.py`).
 *
 * Two channels share the socket:
 *   - **PTY output**         arrives as binary frames (ArrayBuffer).
 *                            Forwarded straight to the IDE terminal.
 *   - **System responses**   arrive as text frames shaped
 *                            "\r\n>>> System: <json>\r\n", one
 *                            command response per frame. Parsed
 *                            once via `_parseSystemFrame` — every
 *                            command waiter dispatches on the JSON
 *                            `type` field, no per-call regex.
 *
 * The board sends the request id back as `path` (or implicitly via
 * the response type for singleton commands like `version`) so the
 * matcher predicates stay tiny.
 */
export class WebSocketShellHandler extends BoardProtocol {
  constructor() {
    super()
    this.socket = null
    this.boardStore = useBoardStore()
    this.eventListeners = new Map()
    this.connected = false
    // Populated by `_probeFeatures` on connect. Old boards (pre-1.1.0
    // ws_shell.py) don't reply to `{cmd:"version"}` and the set stays
    // empty — feature-gated UI hides itself.
    this._features = new Set()
    this._boardVersion = null

    // In-flight connect() promise, shared with callers that arrive
    // while the socket is still opening (see connect()).
    this._connecting = null

    // Connect-time script sync, awaited by scriptsSynced() so nobody
    // launches a managed script that is still being replaced.
    this._scriptSync = null
  }

  get capabilities() {
    return {
      wifi:         this._features.has("wifi_scan"),
      fileExplorer: this._features.has("listdir"),
      tcpRelay:     this._features.has("tcp_relay"),
      boardVersion: this._boardVersion,
      startupScript: false,
    }
  }

  // =================================================== event system (internal)

  on(event, listener) {
    if (!this.eventListeners.has(event)) this.eventListeners.set(event, [])
    this.eventListeners.get(event).push(listener)
  }

  off(event, listener) {
    const ls = this.eventListeners.get(event)
    if (!ls) return
    const i = ls.indexOf(listener)
    if (i > -1) ls.splice(i, 1)
  }

  emit(event, ...args) {
    this.eventListeners.get(event)?.forEach(l => l(...args))
  }

  send(data) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(data)
    }
  }

  /** Pass-through used by the terminal bridge to forward keystrokes. */
  exec(data) { this.send(data) }

  // =================================================== lifecycle

  isConnected() {
    return this.connected && this.socket?.readyState === WebSocket.OPEN
  }

  async connect(board) {
    if (!board.wsShell) {
      toast.error(t("board.wsShellNotConfigured"))
      return false
    }
    if (this.isConnected()) return true

    // A caller that arrives while the socket is still opening (the
    // capture page's auto-connect racing a header click) joins the
    // in-flight attempt instead of being told "connected" before the
    // capability probe below has answered.
    if (this._connecting) return this._connecting

    this._connecting = new Promise(resolve => {
      const socket = new WebSocket(board.wsShell)
      this.socket = socket
      this.socket.binaryType = "arraybuffer"
      const opened = this._waitForOpen(socket, resolve)

      this.socket.onopen = async () => {
        opened()
        this.connected = true
        toast.success(t("board.shellConnected"))
        this.socket.send('\r')

        // Resolve only once the capability probe has answered (or timed
        // out on a pre-1.1.0 ws_shell). Callers gate on `capabilities`
        // right after connect — the voice recorder checks tcpRelay
        // before starting its daemon — and used to read the empty
        // pre-probe set because connect resolved in the same tick the
        // probe was sent. Script sync stays in the background (it can
        // take seconds on a first connect); scriptsSynced() exposes it.
        await this._probeFeatures()
        if (!this.isConnected()) {
          // Dropped mid-probe: onerror / onclose already cleaned up.
          resolve(false)

          return
        }
        this.boardStore.connected = true
        this._scriptSync = this._uploadBoardScripts()
          .catch(e => console.warn("[script-sync] failed:", e?.message || e))
        resolve(true)
      }

      this.socket.onerror = err => {
        opened()
        console.error("WebSocket Shell error:", err)
        this.boardStore.showSecureConnectDialog = true
        this.connected = false
        this.boardStore.connected = false
        this._cleanup()
        resolve(false)
      }

      this.socket.onclose = () => {
        this.connected = false
        this.boardStore.connected = false
        this._cleanup()
      }

      this.socket.onmessage = event => this.emit('log', event.data)
    }).finally(() => {
      this._connecting = null
      this._cancelConnect = null
    })

    return this._connecting
  }

  // Gives up on a connection that is still opening, without a dialog or a
  // message: a capture page does this when the student picks the webcam,
  // which needs no board. A connection already open is left alone.
  cancelConnect() {
    this._cancelConnect?.()
  }

  // Stops waiting for `socket` if it has not opened in OPEN_TIMEOUT_MS
  // (nothing answered: no board at this address) or when cancelConnect() is
  // called. Neither is a certificate problem, so no Secure Connect dialog;
  // only the timeout says so to the student. Returns the function to call
  // once the socket has opened or failed by itself.
  _waitForOpen(socket, resolve) {
    let timer = null
    const giveUp = timedOut => {
      if (socket.readyState !== WebSocket.CONNECTING) return
      clearTimeout(timer)
      socket.onopen = null
      socket.onerror = null
      socket.onclose = null
      socket.onmessage = null
      socket.close()
      if (this.socket === socket) this._cleanup()
      this.boardStore.connected = false
      if (timedOut) toast.error(t("board.notFound"))
      resolve(false)
    }
    timer = setTimeout(() => giveUp(true), OPEN_TIMEOUT_MS)
    this._cancelConnect = () => giveUp(false)

    return () => clearTimeout(timer)
  }

  async disconnect() {
    if (this.socket) this.socket.close()
    this._cleanup()
  }

  _cleanup() {
    this.connected = false
    this.socket = null
    this._features = new Set()
    this._scriptSync = null
    this.boardStore.capabilitiesRevision++
  }

  async rebootBoard() { this.send("reboot\r") }

  /**
   * Resolves once the connect-time script sync has settled. Consumers
   * that launch a managed script (voice capture starts
   * /root/scripts/voice_stream.py) wait on this so a first connect
   * after an IDE update never runs a half-written or outdated copy.
   */
  async scriptsSynced() {
    if (this._scriptSync) await this._scriptSync
  }

  // =================================================== frame helpers

  /**
   * Parse a websocket frame as a system response.
   * Returns the parsed JSON or null when this frame isn't ours
   * (binary PTY output, malformed text, plain shell echo).
   */
  _parseSystemFrame(data) {
    if (typeof data !== 'string') return null
    const m = data.match(SYS_LINE_RE)
    if (!m) return null
    try { return JSON.parse(m[1]) } catch (_) { return null }
  }

  /**
   * Decode log frames (binary or text) to a string for shell-output
   * pattern matching — used by the run-end / deploy-done markers
   * that arrive as PTY echo bytes, not as system responses.
   */
  _logToString(data) {
    if (typeof data === 'string') return data
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      return new TextDecoder().decode(data)
    }
    return null
  }

  /**
   * Send `{cmd, ...args}` over the system channel and resolve when a
   * response satisfying `match(msg)` arrives. `error` responses and
   * the timeout both resolve to `defaultValue` so callers stay flat.
   */
  _sendCommand({ cmd, args = {}, match, defaultValue = null, timeoutMs = 5000 }) {
    return new Promise(resolve => {
      let listener
      const finish = value => { this.off('log', listener); resolve(value) }
      listener = data => {
        const msg = this._parseSystemFrame(data)
        if (!msg) return
        if (msg.type === 'error') finish(defaultValue)
        else if (match(msg))      finish(msg)
      }
      this.on('log', listener)
      setTimeout(() => finish(defaultValue), timeoutMs)
      this.socket.send(`__SYSTEM__:${JSON.stringify({ cmd, ...args })}`)
    })
  }

  // =================================================== capabilities probe

  async _probeFeatures() {
    const msg = await this._sendCommand({
      cmd: "version",
      match: m => m.type === "version",
      timeoutMs: 3000,
    })
    if (!msg) return
    for (const f of msg.features || []) this._features.add(f)
    this._boardVersion = msg.version || null
    // Force the boardStore.capabilities getter to re-run so dependent
    // UI flips on (handler is markRaw, so Vue can't track our Set).
    this.boardStore.capabilitiesRevision++
  }

  // =================================================== file explorer

  async listDir(path) {
    const msg = await this._sendCommand({
      cmd: "listdir",
      args: { path },
      match: m => m.type === "listdir" && m.path === path,
      defaultValue: { entries: [] },
    })
    return msg.entries || []
  }

  async createNewFolder(path) {
    // Stop any running script first so the mkdir command goes to the
    // shell, not into a python3 process holding the PTY foreground.
    await this.interrupt()
    await this.execShell(`mkdir -p '${shellQuote(path)}'`)
    return true
  }

  async deleteFileOrFolder(path) {
    if (!path || path === "/" || path === "/root" || path === "/maixapp") {
      toast.error(t("file.cannotDeleteRoot"))
      return false
    }
    await this.interrupt()
    await this.execShell(`rm -rf '${shellQuote(path)}'`)
    return true
  }

  /**
   * Pull a file off the board and trigger a browser download.
   * `download_start` arrives first, then a stream of `download_chunk`
   * messages, then `download_done`.
   */
  /**
   * Pull a file into memory as a Blob. Used by file explorer to feed
   * the browser-download helper, and by capture flows that need the
   * bytes themselves (voice WAV / MFCC PNG). Returns null on failure.
   */
  async readFile(path) {
    const chunks = []
    const ok = await new Promise(resolve => {
      let listener
      const finish = success => { this.off('log', listener); resolve(success) }
      listener = data => {
        const msg = this._parseSystemFrame(data)
        if (!msg) return
        // ws_shell error replies don't carry the path field, so we
        // can't filter them by path. Any error frame received while
        // we're the active waiter is for our cmd — fail fast instead
        // of waiting out the 60 s safety timeout.
        if (msg.type === "error") { finish(false); return }
        if (msg.path !== path) return
        if (msg.type === "download_chunk") {
          chunks.push(base64ToBytes(msg.data))
        } else if (msg.type === "download_done") {
          finish(true)
        }
      }
      this.on('log', listener)
      // 60 s safety covers the typical 10 MB cvimodel; bigger files
      // just need more time, but a true hang shouldn't lock the UI.
      setTimeout(() => finish(false), 60000)
      this.socket.send(`__SYSTEM__:${JSON.stringify({ cmd: "download", path })}`)
    })
    return ok ? new Blob(chunks) : null
  }

  async downloadFile(path) {
    const blob = await this.readFile(path)
    if (!blob) {
      toast.error(t("file.downloadFailed", { path }))
      return false
    }
    triggerBrowserDownload(blob, path.split("/").pop())
    return true
  }

  // =================================================== wifi
  //
  // Backed by ws_shell.py 1.2.0+ wpa_cli wrappers. Old boards reply
  // "unknown cmd" → defaultValue → UI shows empty list / not-connected
  // / failed-connect. Capabilities.wifi is gated on the version probe
  // so the menu button stays disabled in that case anyway.

  async listWifi() {
    const msg = await this._sendCommand({
      cmd: "wifi_scan",
      match: m => m.type === "wifi_scan",
      defaultValue: { networks: [] },
      timeoutMs: 10000,   // wpa_cli scan + 2 s sleep on the board
    })
    return msg.networks || []
  }

  async checkWifi() {
    const msg = await this._sendCommand({
      cmd: "wifi_status",
      match: m => m.type === "wifi_status",
      defaultValue: { connected: false, info: {} },
      timeoutMs: 3000,
    })
    return { connected: !!msg.connected, info: msg.info || {} }
  }

  async connectWifi(ssid, password) {
    const msg = await this._sendCommand({
      cmd: "wifi_connect",
      args: { ssid, psk: password },
      match: m => m.type === "wifi_connect",
      defaultValue: { success: false },
      timeoutMs: 30000,   // assoc + auth + DHCP can run ~15 s
    })
    return !!msg.success
  }

  // =================================================== tcp relay
  // Forwards a localhost-TCP socket (e.g. voice_stream.py on :5000)
  // through the existing wss:// shell connection so subsystem daemons
  // don't need their own TLS port. Returns a stream-like handle:
  //   { send(bytes|string), close() }
  // and invokes `onData(Uint8Array)` / `onClose()` callbacks for
  // incoming frames + EOF. Caller is responsible for calling
  // `.close()` when done; otherwise the board keeps the loopback
  // socket open until the ws disconnects.

  // =================================================== board scripts auto-sync
  //
  // Patches IDE-managed scripts onto the board exactly *once per
  // version*, never on every connect. Driven by `currentBoard.
  // managedScripts` (declared in the board metadata) plus a registry
  // file at /root/.kbmai_scripts.json that records what's already
  // installed.
  //
  // Decision is hash-based, not size-based: SHA-256(file content)
  // truncated to 16 hex. Bundled hash is computed on demand from the
  // file text Vite already pulled in via the scripts/*.py glob, so a
  // forgotten version bump still triggers an upload when the content
  // genuinely changed. The `version` field in the manifest is a
  // human-readable label for logs and the reboot-nag toast — it does
  // not gate anything.
  //
  // Bootstrap path (no registry yet — typical first connect after
  // vendor's deploy_services.bat): we read each on-board file and
  // compare its hash. If it matches the bundle, just stamp the
  // registry; if it differs, upload + stamp. Either way the next
  // connect enters the fast registry-only path.
  //
  // Atomic writes: every payload goes to <dest>.tmp first, then a
  // shell `mv` flips the file in one step. A network drop mid-upload
  // leaves <dest>.tmp partial but <dest> intact — the board still
  // boots.

  async _uploadBoardScripts() {
    const workspaceStore = useWorkspaceStore()
    const board = workspaceStore.currentBoard
    const managed = board?.managedScripts || []
    if (managed.length === 0) return

    // Resolve bundled text + hash for each managed script. The
    // scripts URLs come from the Vite glob in main.js (board.scripts),
    // so we can match by trailing /<name>.
    //
    // CRLF normalisation: source files committed from Windows can
    // arrive with `\r\n`. busybox sh on the board chokes on a CRLF
    // shebang (`#!/bin/sh\r` => "no such interpreter"), and Python
    // can pick up stray `\r` inside string literals. We strip to LF
    // both in the bundle (before hashing + writing) and when reading
    // the board copy back for comparison so the hash check stays
    // deterministic regardless of which side originally had CRLF.
    const enriched = []
    for (const m of managed) {
      const url = (board.scripts || []).find(s => s.endsWith(`/${m.name}`))
      if (!url) {
        console.warn(`[script-sync] bundle missing for ${m.name}`)
        continue
      }
      try {
        const res = await fetch(url)
        if (!res.ok) {
          console.warn(`[script-sync] fetch ${m.name} -> ${res.status}`)
          continue
        }
        const text = normaliseLineEndings(await res.text())
        const hash = await this._computeFileHash(text)
        enriched.push({ ...m, text, hash })
      } catch (e) {
        console.warn(`[script-sync] fetch ${m.name} failed:`, e?.message || e)
      }
    }
    if (enriched.length === 0) return

    const registry = await this._readScriptRegistry()
    const isBootstrap = registry === null
    const newRegistry = registry ? { ...registry } : {}
    let needsReboot = false
    const upgraded = []

    for (const s of enriched) {
      const known = registry?.[s.name]
      if (known && known.hash === s.hash) continue   // fast path: registry confirms match

      // Either no registry entry, or it disagrees with the bundled
      // hash. Verify against the on-board file before deciding to
      // upload — this also lets the bootstrap branch skip uploads
      // when vendor's deploy_services.bat already installed matching
      // copies.
      let onBoardHash = null
      const blob = await this.readFile(s.dest)
      if (blob) {
        try {
          const onBoardText = normaliseLineEndings(await blob.text())
          onBoardHash = await this._computeFileHash(onBoardText)
        } catch (_) { /* ignore — treat as missing */ }
      }

      if (onBoardHash === s.hash) {
        // Already up-to-date — just stamp the registry so the next
        // connect takes the fast path.
        newRegistry[s.name] = { version: s.version, hash: s.hash }
        continue
      }

      // Real upgrade. Atomic: chunked-upload to .tmp then mv.
      try {
        await this._writeAtomicFile(s.dest, s.text)
        const oldVer = known?.version || (isBootstrap ? "vendor" : "none")
        console.log(`[script-sync] ${s.name}: ${oldVer} -> ${s.version}`)
        newRegistry[s.name] = { version: s.version, hash: s.hash }
        upgraded.push(s)
        if (s.needsReboot) needsReboot = true
      } catch (e) {
        console.warn(`[script-sync] ${s.name} write failed:`, e?.message || e)
      }
    }

    // Persist registry only if it actually changed (avoid pointless
    // wss roundtrip on no-op connects).
    if (JSON.stringify(newRegistry) !== JSON.stringify(registry || {})) {
      try {
        await this._writeAtomicFile(SCRIPT_REGISTRY_PATH, JSON.stringify(newRegistry, null, 2))
      } catch (e) {
        console.warn(`[script-sync] registry write failed:`, e?.message || e)
      }
    }

    if (needsReboot) {
      const names = upgraded.filter(s => s.needsReboot).map(s => s.name).join(", ")
      toast.info(
        t("board.scriptsUpdatedReboot", { names }),
        { autoClose: 8000 },
      )
    }
  }

  // SHA-256 of `text`, truncated to 16 hex chars (64 bits — collision
  // probability negligible for the handful of scripts we manage).
  async _computeFileHash(text) {
    const buf = new TextEncoder().encode(text)
    const digest = await crypto.subtle.digest("SHA-256", buf)
    return [...new Uint8Array(digest)]
      .map(b => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 16)
  }

  // Returns the parsed registry object, null when the file is absent
  // or unreadable (caller treats null as "bootstrap mode").
  async _readScriptRegistry() {
    const stat = await this.statFile(SCRIPT_REGISTRY_PATH)
    if (!stat.exists) return null
    const blob = await this.readFile(SCRIPT_REGISTRY_PATH)
    if (!blob) return null
    try {
      return JSON.parse(await blob.text())
    } catch (e) {
      console.warn("[script-sync] registry corrupt; treating as fresh:", e)
      return null
    }
  }

  // Chunked-upload to <path>.tmp, then `mv` it onto <path>. The mv
  // is atomic on the same filesystem, so a partial upload can't
  // brick the board — <path> is only replaced after every chunk
  // landed cleanly.
  async _writeAtomicFile(path, content) {
    const tmpPath = `${path}.tmp`
    const buf = await this._toArrayBuffer(content)
    await this._uploadFileChunked(tmpPath, buf)

    const counter = this._syncMvCounter = (this._syncMvCounter || 0) + 1
    const marker = `__KB_SYNC_DONE_${counter}_${Date.now()}__`
    await this._execAndWaitForMarker(
      `mv -f '${shellQuote(tmpPath)}' '${shellQuote(path)}'; echo ${marker}`,
      marker,
      5000,
    )
  }

  async tcpRelay(port, { onData, onClose } = {}) {
    const open = await this._sendCommand({
      cmd: "tcp_relay_open",
      args: { port },
      match: m => m.type === "tcp_relay_open",
      defaultValue: { ok: false, error: "timeout" },
      timeoutMs: 5000,
    })
    if (!open.ok) {
      throw new Error(`tcp_relay open failed: ${open.error || "unknown"}`)
    }

    const listener = data => {
      const msg = this._parseSystemFrame(data)
      if (!msg) return
      if (msg.type === "tcp_relay_data") {
        if (onData) {
          // base64 -> Uint8Array, caller decodes if it expects text
          const bin = atob(msg.data || "")
          const u8 = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
          onData(u8)
        }
      } else if (msg.type === "tcp_relay_closed") {
        this.off("log", listener)
        if (onClose) onClose()
      }
    }
    this.on("log", listener)

    return {
      send: bytes => {
        let b64
        if (bytes instanceof Uint8Array) {
          let s = ""
          for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
          b64 = btoa(s)
        } else {
          b64 = btoa(String(bytes))
        }
        this.socket.send(`__SYSTEM__:${JSON.stringify({ cmd: "tcp_relay_send", data: b64 })}`)
      },
      close: () => {
        this.off("log", listener)
        this.socket.send(`__SYSTEM__:${JSON.stringify({ cmd: "tcp_relay_close" })}`)
      },
    }
  }

  // =================================================== transport primitives

  async writeFile(path, content) {
    const buf = await this._toArrayBuffer(content)
    if (buf.byteLength > LARGE_FILE_THRESHOLD) {
      const name = path.split("/").pop()
      const mb = (buf.byteLength / 1024 / 1024).toFixed(2)
      toast.info(t("file.uploading", { name, size: mb }))
    }
    await this._uploadFileChunked(path, buf)
  }

  async statFile(path) {
    const msg = await this._sendCommand({
      cmd: "stat",
      args: { path },
      match: m => m.type === "stat" && m.path === path,
      defaultValue: { exists: false, size: 0, error: true },
      timeoutMs: 3000,
    })
    if (msg.error) return msg
    return { exists: !!msg.exists, size: msg.size || 0 }
  }

  async execShell(cmd) { this.send(cmd + "\r") }

  async interrupt() {
    this.send("\x03")
    await new Promise(r => setTimeout(r, 300))
  }

  writeInput(data) { this.send(data) }

  async attachOutput(callback) {
    // Filter system-response frames so they don't show up as JSON
    // garbage in the user-facing terminal — only PTY output reaches
    // the consumer.
    const wrapped = data => {
      if (this._parseSystemFrame(data) !== null) return
      callback(data)
    }
    this.on('log', wrapped)
    return () => this.off('log', wrapped)
  }

  // =================================================== chunked upload

  async _uploadFileChunked(path, contentArrayBuffer) {
    const bytes = new Uint8Array(contentArrayBuffer)

    const sendChunk = async (mode, b64) => {
      const ack = await this._sendCommand({
        cmd: "upload",
        args: { path, mode, data: b64 },
        match: m => m.type === "uploaded" && m.path === path,
        timeoutMs: 15000,
      })
      if (!ack) throw new Error(t("file.uploadFailed", { path }))
    }

    // Empty content still needs one round-trip (mode=wb) so the file
    // is truncated; without it writing "" was a silent no-op and the
    // last value lingered (e.g. /maixapp/auto_start.txt).
    if (bytes.length === 0) {
      await sendChunk("wb", "")
      return
    }

    let offset = 0
    while (offset < bytes.length) {
      const mode = offset === 0 ? "wb" : "ab"
      const chunk = bytes.subarray(offset, offset + UPLOAD_CHUNK_SIZE)
      // btoa needs a string — build it 8 KB at a time so a multi-MB
      // chunk doesn't blow the apply() spread argument limit.
      let binary = ""
      for (let i = 0; i < chunk.length; i += 8192) {
        binary += String.fromCharCode.apply(null, chunk.subarray(i, i + 8192))
      }
      await sendChunk(mode, btoa(binary))
      offset += UPLOAD_CHUNK_SIZE
    }
  }

  async _toArrayBuffer(content) {
    if (content instanceof ArrayBuffer)             return content
    if (content instanceof Blob)                    return content.arrayBuffer()
    if (typeof content === 'string')                return new TextEncoder().encode(content).buffer
    if (ArrayBuffer.isView(content))                return content.buffer
    throw new Error(`writeFile: unsupported content type (${typeof content})`)
  }

  // =================================================== upload hook (Run mode)

  async _afterUpload(_writeStartup) {
    // ws_shell doesn't kill PTY children on Ctrl-C, so kill the
    // previous run.py surgically (killall would nuke ws_shell itself).
    const runPy = appPath("run.py")
    await this.execShell(
      `ps | grep "${runPy}" | grep -v grep | awk '{print $1}' | xargs kill -9`,
    )
    await new Promise(r => setTimeout(r, 500))

    // Tail the run with a unique end marker so the IDE flips the
    // running flag back off when the script exits naturally. The
    // returned snippet — not the bare marker — gets appended to the
    // python invocation; see _armRunEndWatcher for why.
    const sentinel = this._armRunEndWatcher()
    await this.execShell(`python3 ${runPy}; ${sentinel}`)
    toast.success(t("board.codeUploadedRunning"))
  }

  // Register a one-shot listener that flips boardStore.running back
  // to false when the just-launched script finishes. Returns a shell
  // snippet to append after the python invocation; that snippet
  // prints the marker only after shell variable expansion, so the
  // PTY echo of the command line itself never contains the assembled
  // marker substring. Without that split, the watcher would match
  // the marker in the command echo and reset `running` to false
  // before the user's loop even started — leaving the upload icon
  // stuck on Upload instead of switching to Stop.
  _armRunEndWatcher() {
    const myRunId = (this._runId = (this._runId || 0) + 1)
    const id = `${myRunId}_${Date.now()}`
    const marker = `__KB_PROG_END_${id}__`
    let listener
    listener = data => {
      const str = this._logToString(data)
      if (str === null || !str.includes(marker)) return
      this.off('log', listener)
      // A newer run already started? Let its watcher own the flag.
      if (this._runId === myRunId) this.boardStore.running = false
    }
    this.on('log', listener)
    // \${M} stays literal in the JS template so the shell does the
    // expansion at runtime; the assembled marker only appears in the
    // command's stdout, never in the line we send.
    return `M='__KB_PROG_END'; echo "\${M}_${id}__"`
  }

  // =================================================== deploy-as-app

  /**
   * Install the user's project as a packaged Maix App at
   * /maixapp/apps/<id>/. payload = { appId, autoStart, files }.
   * Re-uses the Run-mode model + lib uploaders so a deployed run.py
   * sees exactly the same /root/model/ + sibling .py files it would
   * see when launched via Run.
   */
  async deployAsApp({ appId, autoStart = false, files = [] }, fs) {
    if (!appId) throw new Error("deployAsApp: appId is required")
    const appDir = `/maixapp/apps/${appId}`
    await this.execShell(`mkdir -p ${appDir}`)
    await new Promise(r => setTimeout(r, 200))

    if (fs) await this.uploadModelIfNeeded(fs)
    await this._uploadAppLibs(appDir)

    for (const f of files) {
      await this.writeFile(`${appDir}/${f.name}`, f.content)
    }

    // /maixapp/auto_start.txt = single line with the app id (no
    // newline in the existing test sample on the device). Empty
    // file = no auto-run.
    await this.writeFile("/maixapp/auto_start.txt", autoStart ? appId : "")

    // The launcher reads /maixapp/apps/app.info (INI) at startup and
    // does NOT rescan apps/ at runtime. Chain regen + restart launcher
    // in one shell command and wait for an `echo <marker>` so the UI
    // only shows success once everything's actually live.
    const marker = `__KB_DEPLOY_DONE_${Date.now()}__`
    const finalize =
      "python3 /maixapp/apps/gen_app_info.py; " +
      "ps | grep -E 'launcher_daemon|launcher daemon' | grep -v grep | awk '{print $1}' | xargs -r kill -9; " +
      "sleep 1; " +
      "/maixapp/apps/launcher/launcher_daemon > /dev/null 2>&1 & " +
      "sleep 3; " +
      `echo ${marker}`
    await this._execAndWaitForMarker(finalize, marker, 20000)
    return true
  }

  async _uploadAppLibs(appDir) {
    for (const lib of await this._collectAppLibs()) {
      await this.writeFile(`${appDir}/${lib.name}`, lib.content)
    }
  }

  /**
   * Send a shell command and wait for `<marker>` to appear in PTY
   * output (i.e. `echo <marker>` ran). Used to synchronise on async
   * tail steps like launcher_daemon's 2-3 s warm-up. Falls back to
   * resolving on timeout so the UI never hangs forever.
   */
  _execAndWaitForMarker(cmd, marker, timeoutMs = 15000) {
    return new Promise(resolve => {
      let listener, settled = false
      const finish = () => {
        if (settled) return
        settled = true
        this.off('log', listener)
        resolve()
      }
      listener = data => {
        const str = this._logToString(data)
        if (str !== null && str.includes(marker)) finish()
      }
      this.on('log', listener)
      setTimeout(finish, timeoutMs)
      this.send(cmd + "\r")
    })
  }
}


// --------------------------- module-private helpers ---------------------------

function shellQuote(s) {
  // Single-quote a path for `'...'` shell escaping. Inner ' becomes
  // '\\''. Doesn't try to handle every shell pathology — paths from
  // the file-explorer dialog are vetted upstream.
  return s.replace(/'/g, "'\\''")
}

function normaliseLineEndings(text) {
  // CRLF -> LF + bare CR -> LF. Targets shell + Python scripts that
  // run on the Linux board; binary content isn't expected here so
  // we don't bother sniffing.
  return text.replace(/\r\n?/g, "\n")
}

function base64ToBytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
