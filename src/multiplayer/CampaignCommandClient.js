/**
 * Client wrapper for the server-authoritative flagship command API (`api/command.php`).
 * Enforces idempotent command IDs, optimistic revision tracking, and structured errors.
 */
export class CampaignCommandClient {
  /**
   * @param {object} options
   * @param {string} options.teamCode
   * @param {string} [options.campaignId]
   * @param {string} [options.endpoint]
   * @param {RequestCredentials} [options.credentials]
   * @param {typeof globalThis.fetch} [options.fetchImpl]
   * @param {number | null} [options.revision]
   * @param {() => string} [options.idFactory]
   */
  constructor({
    teamCode,
    campaignId = "initial",
    endpoint = "./api/command.php",
    credentials = "include",
    fetchImpl = globalThis.fetch,
    revision = null,
    idFactory = () => `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  }) {
    if (!teamCode) throw new TypeError("CampaignCommandClient requires teamCode");
    this.teamCode = String(teamCode);
    this.campaignId = String(campaignId);
    this.endpoint = endpoint;
    this.credentials = credentials;
    this.fetchImpl = fetchImpl;
    /** @type {number | null} */
    this.revision = revision;
    this.idFactory = idFactory;
  }

  /**
   * @param {Record<string, any>} payload
   * @param {{ commandId?: string, baseRevision?: number | null }} [options]
   */
  async send(payload, { commandId = this.idFactory(), baseRevision = this.revision } = {}) {
    const body = {
      teamCode: this.teamCode,
      campaignId: this.campaignId,
      commandId,
      ...(baseRevision !== null ? { baseRevision } : {}),
      ...payload,
    };
    const response = await this.fetchImpl(this.endpoint, {
      method: "POST",
      credentials: this.credentials,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (typeof data?.revision === "number") {
      this.revision = data.revision;
    }
    if (!response.ok || data?.ok !== true) {
      return {
        ok: false,
        status: response.status,
        error: data?.error ?? `command-failed-${response.status}`,
        revision: this.revision,
        requiredRank: data?.requiredRank ?? null,
        duplicate: false,
      };
    }
    return {
      ok: true,
      status: response.status,
      duplicate: Boolean(data.duplicate),
      commandId: data.commandId ?? commandId,
      revision: this.revision,
      verified: data.verified ?? null,
      building: data.building ?? null,
    };
  }

  /**
   * @param {Record<string, any>} building
   * @param {{ commandId?: string, baseRevision?: number | null }} [options]
   */
  build(building, options) {
    return this.send({ action: "build", building }, options);
  }

  /**
   * @param {string} buildingId
   * @param {{ commandId?: string, baseRevision?: number | null }} [options]
   */
  repair(buildingId, options) {
    return this.send({ action: "repair", buildingId }, options);
  }

  /**
   * @param {string} buildingId
   * @param {{ commandId?: string, baseRevision?: number | null }} [options]
   */
  demolish(buildingId, options) {
    return this.send({ action: "demolish", buildingId }, options);
  }
}
