import { constants, createPrivateKey, sign, type KeyObject } from "node:crypto";

/**
 * Kalshi's test exchange, written in here rather than set from outside so this
 * can't reach the real one. Money there isn't real, and its keys don't work on
 * the real exchange.
 */
const HOST = "https://demo-api.kalshi.co";
const ROOT = "/trade-api/v2";

export class KalshiError extends Error {
  constructor(
    /** "unsure" means an order may have gone through. */
    readonly kind: "key" | "refused" | "unavailable" | "unsure",
    message: string,
  ) {
    super(message);
  }
}

export type KalshiKey = { id: string; privateKey: string };
type Params = Record<string, string | undefined>;

export type Kalshi = {
  get(path: string, params?: Params): Promise<unknown>;
  post(path: string, body: object): Promise<unknown>;
};

/** Client for Kalshi's API. Docs: https://docs.kalshi.com */
export function kalshi(key: KalshiKey, fetcher: typeof fetch = fetch): Kalshi {
  const privateKey = readKey(key.privateKey);

  async function send(method: "GET" | "POST", path: string, search: string, body?: object) {
    const time = String(Date.now());
    let response: Response;
    try {
      response = await fetcher(`${HOST}${ROOT}${path}${search}`, {
        method,
        headers: {
          "KALSHI-ACCESS-KEY": key.id,
          "KALSHI-ACCESS-TIMESTAMP": time,
          // Covers the path without what comes after the "?".
          "KALSHI-ACCESS-SIGNATURE": signText(`${time}${method}${ROOT}${path}`, privateKey),
          ...(body && { "Content-Type": "application/json" }),
        },
        body: body && JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.name : "network error";
      throw new KalshiError(body ? "unsure" : "unavailable", `Couldn't reach Kalshi (${reason})`);
    }
    if (!response.ok) throw await readError(response, Boolean(body));
    return response.json();
  }

  return {
    get(path, params = {}) {
      const set = Object.entries(params).filter((pair): pair is [string, string] => Boolean(pair[1]));
      const search = new URLSearchParams(set).toString();
      return send("GET", path, search && `?${search}`);
    },
    post: (path, body) => send("POST", path, "", body),
  };
}

function readKey(pem: string): KeyObject {
  try {
    // Some places that store settings turn line breaks into a backslash and an "n".
    return createPrivateKey(pem.replace(/\\n/g, "\n").trim());
  } catch {
    throw new KalshiError("key", "The Kalshi private key isn't a complete key file");
  }
}

function signText(text: string, key: KeyObject): string {
  const data = Buffer.from(text);
  if (key.asymmetricKeyType === "ed25519") return sign(null, data, key).toString("base64");
  return sign("sha256", data, {
    key,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
  }).toString("base64");
}

async function readError(response: Response, isOrder: boolean): Promise<KalshiError> {
  const { status } = response;
  const body = await response.json().catch(() => null);
  const error = body?.error ?? body;
  const said = [error?.message, error?.details].filter((part) => part && typeof part === "string");
  const message = said.join(": ") || `status ${status}`;
  // An order can also get a 403 because of where it came from.
  if (status === 401 || (status === 403 && !isOrder)) {
    return new KalshiError("key", `Kalshi refused the key: ${message}`);
  }
  if (status >= 500 || status === 408) {
    return new KalshiError(isOrder ? "unsure" : "unavailable", `Kalshi failed: ${message}`);
  }
  if (status === 429) return new KalshiError("unavailable", `Too many requests to Kalshi: ${message}`);
  return new KalshiError("refused", message);
}
