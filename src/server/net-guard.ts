import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";

/**
 * Outbound-connection guard (SSRF protection).
 *
 * Users can point Reach at their own LLM endpoint or SMTP server. Without a
 * guard, the server would connect to whatever host it is given, including
 * cloud metadata endpoints, localhost services and the private network. Every
 * outbound connection the user controls goes through `guardedLookup`, which
 * resolves the hostname and refuses non-public addresses. The checked address
 * is the one actually connected to, so DNS rebinding cannot swap it afterwards.
 */

const blocked = new BlockList();
// IPv4
for (const [net, prefix] of [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
] as const) {
  blocked.addSubnet(net, prefix, "ipv4");
}
// IPv6
for (const [net, prefix] of [
  ["::", 128], // unspecified
  ["::1", 128], // loopback
  ["64:ff9b:1::", 48], // local-use NAT64
  ["100::", 64], // discard
  ["2001:db8::", 32], // documentation
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["ff00::", 8], // multicast
] as const) {
  blocked.addSubnet(net, prefix, "ipv6");
}

/** Embedded IPv4 in ::ffff:a.b.c.d (mapped) and 64:ff9b::a.b.c.d (NAT64). */
function embeddedIpv4(address: string): string | null {
  const lower = address.toLowerCase();
  const dotted = lower.match(/^(?:::ffff:|64:ff9b::)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) return dotted[1];
  const hex = lower.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return null;
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  if (family === 4) return !blocked.check(address, "ipv4");
  const v4 = embeddedIpv4(address);
  if (v4) return isIP(v4) === 4 && !blocked.check(v4, "ipv4");
  return !blocked.check(address, "ipv6");
}

export class BlockedTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedTargetError";
  }
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;

/**
 * Drop-in `lookup` for net/tls/http connections. Resolves the hostname and
 * fails the connection if any resolved address is not public (unless private
 * targets are allowed, for local development).
 */
export function createGuardedLookup(allowPrivate: boolean) {
  return function guardedLookup(
    hostname: string,
    options: { all?: boolean; family?: number } | number | LookupCallback,
    maybeCallback?: LookupCallback
  ): void {
    const callback = (typeof options === "function" ? options : maybeCallback) as LookupCallback;
    const opts = typeof options === "object" && options !== null ? options : {};
    dnsLookup(hostname, { all: true, family: opts.family ?? 0 }, (err, addresses) => {
      if (err) return callback(err, opts.all ? [] : "");
      const list = addresses as LookupAddress[];
      if (list.length === 0) {
        return callback(new BlockedTargetError(`No addresses for ${hostname}.`), opts.all ? [] : "");
      }
      if (!allowPrivate) {
        const bad = list.find((a) => !isPublicAddress(a.address));
        if (bad) {
          return callback(
            new BlockedTargetError(
              `Refusing to connect to ${hostname}: it resolves to a private or reserved address.`
            ),
            opts.all ? [] : ""
          );
        }
      }
      if (opts.all) return callback(null, list);
      callback(null, list[0].address, list[0].family);
    });
  };
}

/** Resolve a hostname once and return a public address to pin a connection to. */
export function resolvePublicAddress(hostname: string, allowPrivate: boolean): Promise<string> {
  if (isIP(hostname)) {
    if (!allowPrivate && !isPublicAddress(hostname)) {
      return Promise.reject(
        new BlockedTargetError(`Refusing to connect to private or reserved address ${hostname}.`)
      );
    }
    return Promise.resolve(hostname);
  }
  return new Promise((resolve, reject) => {
    createGuardedLookup(allowPrivate)(hostname, { all: false }, (err, address) => {
      if (err) reject(err);
      else resolve(address as string);
    });
  });
}

export interface UrlPolicy {
  allowPrivate: boolean;
  /** Plain http is only allowed for private targets (a local Ollama) when they are allowed. */
  allowHttp: boolean;
}

/** Static checks before any network I/O: scheme, credentials in URL, IP literals. */
export function assertAllowedUrl(raw: string, policy: UrlPolicy): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedTargetError("Endpoint URL is not valid.");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && policy.allowHttp)) {
    throw new BlockedTargetError("Endpoint must use https.");
  }
  if (url.username || url.password) {
    throw new BlockedTargetError("Endpoint URL must not contain credentials.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !policy.allowPrivate && !isPublicAddress(host)) {
    throw new BlockedTargetError("Endpoint points at a private or reserved address.");
  }
  if (!policy.allowPrivate && /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) {
    throw new BlockedTargetError("Endpoint points at a local hostname.");
  }
  return url;
}
