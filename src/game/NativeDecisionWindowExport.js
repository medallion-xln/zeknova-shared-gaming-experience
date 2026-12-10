// R0I-2 Z4: opt-in export of one sealed SENTINEL_ZEKNOVA_NATIVE_DECISION_WINDOW_INPUT_V1
// per captured Forest decision menu. Observation only: it reads the bound menu, an
// optional Prime shadow recommendation and attested incumbent records, and never
// issues, dispatches or mutates anything. Sentinel Grid rebuilds the inspection
// record offline with buildWindowRecord(input).
export const WINDOW_INPUT_CONTRACT = "SENTINEL_ZEKNOVA_NATIVE_DECISION_WINDOW_INPUT_V1";
export const WINDOW_EXPORT_ID = "zeknova-native-decision-window-export-v1";
const EXPORT_AUTHORITY = Object.freeze({ tier: "R0", canDispatch: false, canMutateLiveWorld: false });

/** Same rule as Sentinel's contract/record-contract.mjs: sorted keys, finite numbers only. */
export function canonical(value) {
  if (typeof value === "number") { if (!Number.isFinite(value)) throw new Error("Window export refuses non-finite numbers."); return JSON.stringify(value); }
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (typeof value === "object") return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  throw new Error(`Window export refuses ${typeof value} values.`);
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Window export requires WebCrypto SHA-256.");
  const hash = new Uint8Array(await subtle.digest("SHA-256", bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}
export const digest = (value) => sha256Hex(canonical(value));
// The file Sentinel reads is JSON, so hash exactly what JSON keeps.
const plain = (value) => JSON.parse(JSON.stringify(value));

export class NativeDecisionWindowExport {
  constructor({ menuSource, incumbentRecorder = null, primeSource = null, provenance = {}, sessionId, now = () => new Date().toISOString() } = {}) {
    if (typeof menuSource?.capture !== "function") throw new Error("Window export requires the bound Forest decision menu.");
    if (typeof sessionId !== "string" || !sessionId) throw new Error("Window export requires a sessionId.");
    this.menuSource = menuSource;
    this.incumbentRecorder = incumbentRecorder;
    this.primeSource = primeSource;
    this.sessionId = sessionId;
    this.now = now;
    this.provenance = Object.freeze({
      kind: provenance.kind ?? "local-loopback-dry-run",
      productionEligible: false, // live capture needs its own approval and session binding.
      authority: "R0",
      collectorId: provenance.collectorId ?? WINDOW_EXPORT_ID,
      repositoryHead: provenance.repositoryHead ?? null,
      repositoryDirty: provenance.repositoryDirty === true,
      runtimeBuildHash: provenance.runtimeBuildHash ?? null,
    });
    this.sequence = 0;
    this.windows = [];
    this.authority = EXPORT_AUTHORITY;
  }

  /** Capture the current menu as one sealed window input. */
  async capture({ attestedCommandIds = [], nextQuantum = null } = {}) {
    const evidence = this.menuSource.capture();
    const { observation, menu } = evidence;
    const quantum = observation.quantum;
    const prime = this.primeSource ? (this.primeSource(evidence) ?? null) : null;
    if (prime && (prime.observationId !== observation.observationId || prime.observationQuantum !== quantum)) {
      throw new Error("Prime shadow recommendation is not bound to this observation.");
    }
    const incumbentExport = this.incumbentRecorder?.incumbentActionRecords?.({
      sessionId: this.sessionId, attestedCommandIds,
      observationQuantumFor: (id) => (id === observation.observationId ? quantum : undefined),
    }) ?? { status: "INCUMBENT_ACTION_UNAVAILABLE", records: [], withheld: [] };
    const previousSequence = this.sequence || null;
    this.sequence += 1;
    const payload = plain({
      contract: WINDOW_INPUT_CONTRACT, contractVersion: 1,
      provenance: this.provenance,
      session: { sessionId: this.sessionId, sequence: this.sequence, previousSequence, capturedAt: this.now() },
      observation: {
        observationId: observation.observationId, factionId: observation.factionId, quantum,
        nextQuantum, observationHash: await digest(plain(observation)),
      },
      menu,
      prime,
      incumbent: incumbentExport.records,
    });
    const input = { ...payload, integrity: { inputDigest: await digest(payload) } };
    this.windows.push({ sequence: this.sequence, observationId: observation.observationId, inputDigest: input.integrity.inputDigest, incumbentStatus: incumbentExport.status, withheld: incumbentExport.withheld.length });
    if (this.windows.length > 64) this.windows.shift();
    return input;
  }

  snapshot() { return { authority: this.authority, sessionId: this.sessionId, provenance: this.provenance, windows: this.windows.map((w) => ({ ...w })) }; }
}
