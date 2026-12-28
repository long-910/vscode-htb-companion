import type { EnumFinding } from '../../types/findings.js';

const PORT_LINE = /^(\d+)\/(tcp|udp)\s+(open|filtered|closed)\s+(\S+)(?:\s+(.+))?$/gm;
const OS_HINT = /^OS details?:\s+(.+)$/im;
const HTTP_TITLE = /\|_http-title:\s+(.+)$/m;

export function parseNmapText(output: string): EnumFinding[] {
  const findings: EnumFinding[] = [];
  const ts = new Date().toISOString();

  for (const m of output.matchAll(PORT_LINE)) {
    const [, port, proto, state, service, versionRaw] = m;
    if (state !== 'open') {
      continue;
    }
    const version = versionRaw?.trim();
    findings.push({
      type: 'port',
      value: `${port}/${proto}`,
      source: 'nmap',
      confidence: 'high',
      timestamp: ts,
      metadata: { service, version: version ?? '', state },
    });
  }

  const osMatch = OS_HINT.exec(output);
  if (osMatch) {
    findings.push({
      type: 'note',
      value: osMatch[1].trim(),
      source: 'nmap',
      confidence: 'medium',
      timestamp: ts,
      metadata: { kind: 'os-detection' },
    });
  }

  const titleMatch = HTTP_TITLE.exec(output);
  if (titleMatch && titleMatch[1] !== "Site doesn't have a title") {
    findings.push({
      type: 'note',
      value: `HTTP title: ${titleMatch[1].trim()}`,
      source: 'nmap',
      confidence: 'high',
      timestamp: ts,
      metadata: { kind: 'http-title' },
    });
  }

  return findings;
}

function xmlAttr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m?.[1]
    ?.replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function parseNmapXml(xml: string): EnumFinding[] {
  const findings: EnumFinding[] = [];
  const ts = new Date().toISOString();

  for (const block of xml.matchAll(/<port\b[^>]*>[\s\S]*?<\/port>/g)) {
    const portTag = /<port\b[^>]*>/.exec(block[0])?.[0] ?? '';
    const stateTag = /<state\b[^>]*\/?>/.exec(block[0])?.[0] ?? '';
    const serviceTag = /<service\b[^>]*\/?>/.exec(block[0])?.[0] ?? '';
    const proto = xmlAttr(portTag, 'protocol');
    const port = xmlAttr(portTag, 'portid');
    const state = xmlAttr(stateTag, 'state');
    if (!proto || !port || state !== 'open') {
      continue;
    }
    const service = xmlAttr(serviceTag, 'name') ?? '';
    const version = [
      xmlAttr(serviceTag, 'product'),
      xmlAttr(serviceTag, 'version'),
      xmlAttr(serviceTag, 'extrainfo'),
    ]
      .filter(Boolean)
      .join(' ');
    findings.push({
      type: 'port',
      value: `${port}/${proto}`,
      source: 'nmap',
      confidence: 'high',
      timestamp: ts,
      metadata: { service, version, state },
    });
  }

  return findings;
}
