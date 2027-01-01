export function normalizeHttpUrl(rawUrl: string, stripSuffix?: RegExp): string {
  let trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  trimmed = trimmed.replace(/\/+$/, '');
  if (stripSuffix) {
    trimmed = trimmed.replace(stripSuffix, '').replace(/\/+$/, '');
  }
  return trimmed;
}

function isLocalhostUrl(targetUrl: string): boolean {
  try {
    const host = new URL(targetUrl).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return /localhost|127\.0\.0\.1|\[?::1\]?/i.test(targetUrl);
  }
}

interface NodeLikeError {
  name?: string;
  message?: string;
  code?: string;
  address?: string;
  port?: number;
  cause?: unknown;
  errors?: unknown[];
}

function extractErrorDetails(err: unknown): {
  name: string;
  message: string;
  code: string;
  detail: string;
} {
  const e = (err || {}) as NodeLikeError;
  const name = String(e.name || '');
  const message = String(e.message || err || '');

  // Unwrap cause (including Node AggregateError when IPv6 + IPv4 both fail)
  let cause = e.cause as NodeLikeError | undefined;
  let code = String(e.code || '');
  let detail = '';

  if (cause) {
    if (Array.isArray(cause.errors) && cause.errors.length > 0) {
      const first = cause.errors[0] as NodeLikeError;
      code = code || String(first.code || cause.code || '');
      detail = String(first.message || cause.message || '');
    } else {
      code = code || String(cause.code || '');
      detail = String(cause.message || '');
    }
    if (!code && cause.cause) {
      const nested = cause.cause as NodeLikeError;
      code = String(nested.code || '');
      detail = detail || String(nested.message || '');
    }
  }

  return { name, message, code, detail };
}

export function formatFetchError(err: unknown, targetUrl?: string): string {
  const { name, message, code, detail } = extractErrorDetails(err);
  const urlSuffix = targetUrl ? ` (${targetUrl})` : '';
  const localhost = targetUrl ? isLocalhostUrl(targetUrl) : false;

  if (name === 'TimeoutError' || name === 'AbortError' || code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') {
    return `Connection timed out${urlSuffix}. Check that the service is running, the port is reachable from Docker, and no firewall is blocking it.`;
  }

  if (code === 'ECONNREFUSED') {
    if (localhost) {
      return `Connection refused (ECONNREFUSED)${urlSuffix}. Inside Docker/Portainer, "localhost" points to the Playarr container itself — use your server's LAN IP (e.g. http://192.168.1.x:PORT), http://host.docker.internal:PORT, or the container name on a shared Docker network.`;
    }
    return `Connection refused (ECONNREFUSED)${urlSuffix}. Verify the service is running and listening on that host/port.`;
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `Host not found (${code})${urlSuffix}. In Portainer, container names only resolve when both containers are on the same Docker network — otherwise use your server's LAN IP or http://host.docker.internal.`;
  }

  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
    return `Host unreachable (${code})${urlSuffix}. Verify the IP address, port, and Docker network routing.`;
  }

  if (code === 'ECONNRESET') {
    return `Connection reset by peer (ECONNRESET)${urlSuffix}. Check whether the target expects HTTPS instead of HTTP (or vice versa).`;
  }

  if (
    /SELF_SIGNED|CERT_|UNABLE_TO_VERIFY|ERR_TLS|SSL/i.test(code) ||
    /certificate|ssl|tls/i.test(detail) ||
    /certificate|ssl|tls/i.test(message)
  ) {
    return `TLS/SSL certificate error${urlSuffix}: ${detail || message}. Try http:// on your LAN or set NODE_TLS_REJECT_UNAUTHORIZED=0 in container env if using a self-signed cert.`;
  }

  if (message.toLowerCase() === 'fetch failed') {
    const extra = [code, detail].filter(Boolean).join(': ');
    return extra
      ? `Connection failed (${extra})${urlSuffix}`
      : `Connection failed${urlSuffix}. Verify the URL includes http:// or https:// and is reachable from the Playarr container.`;
  }

  return `${message}${code ? ` (${code})` : ''}${urlSuffix}`;
}
