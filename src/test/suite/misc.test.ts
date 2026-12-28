import * as assert from 'assert';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validateFlag } from '../../utils/flag.js';
import { mergeSshConfig } from '../../commands/pwnbox.js';
import { esc, buildHtml } from '../../views/visualizerPanel.js';
import { substituteTemplate, safeBoxName } from '../../services/workspace.js';
import { EnumerationProvider, importOutputToFindings, stripAnsi } from '../../views/enumPanel.js';

suite('Flag validation', () => {
  test('accepts 32-hex machine flags and HTB{} flags', () => {
    assert.strictEqual(validateFlag('0123456789abcdef0123456789ABCDEF'), null);
    assert.strictEqual(validateFlag('  0123456789abcdef0123456789abcdef\n'), null);
    assert.strictEqual(validateFlag('HTB{s0me_fl4g}'), null);
  });

  test('rejects other input', () => {
    assert.ok(validateFlag('nope'));
    assert.ok(validateFlag('0123456789abcdef'));
    assert.ok(validateFlag(''));
  });
});

suite('Pwnbox SSH config', () => {
  const block =
    '# >>> htb-pwnbox (managed by HTB Companion) >>>\nHost htb-pwnbox\n    HostName a\n# <<< htb-pwnbox <<<';

  test('adds the block and keeps other hosts', () => {
    const out = mergeSshConfig('Host github.com\n    User git\n', block);
    assert.ok(out.includes('Host github.com'));
    assert.ok(out.includes('HostName a'));
  });

  test('replaces an existing managed block instead of duplicating it', () => {
    const once = mergeSshConfig('Host x\n    User y\n', block);
    const twice = mergeSshConfig(once, block.replace('HostName a', 'HostName b'));
    assert.strictEqual(twice.match(/Host htb-pwnbox/g)?.length, 1);
    assert.ok(twice.includes('HostName b'));
    assert.ok(twice.includes('Host x'));
  });

  test('removes blocks written by older versions', () => {
    const legacy =
      '# HTB Pwnbox — managed by HTB Companion\nHost htb-pwnbox\n    HostName old\n    User u\n\nHost keep\n    User k\n';
    const out = mergeSshConfig(legacy, block);
    assert.ok(!out.includes('HostName old'));
    assert.ok(out.includes('Host keep'));
    assert.strictEqual(out.match(/Host htb-pwnbox/g)?.length, 1);
  });
});

suite('Enumeration Map HTML', () => {
  test('esc() neutralises HTML', () => {
    assert.strictEqual(esc('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;');
  });

  test('banners from the target are escaped in the webview', () => {
    const html = buildHtml(
      [
        {
          type: 'port',
          value: '80/tcp',
          source: 'nmap',
          confidence: 'high',
          timestamp: new Date().toISOString(),
          metadata: { service: 'http', version: '<script>alert(1)</script>' },
        },
      ],
      '10.10.10.10',
      'Box',
      'NONCE',
    );
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes("script-src 'nonce-NONCE'"));
  });
});

suite('Templates and workspace names', () => {
  test('substituteTemplate keeps unknown placeholders for later passes', () => {
    const out = substituteTemplate('{{ A }} {{B}} {{ C }}', { A: '1', B: '2' });
    assert.strictEqual(out, '1 2 {{ C }}');
  });

  test('safeBoxName strips path separators', () => {
    assert.strictEqual(safeBoxName('../evil'), '__evil');
    assert.strictEqual(safeBoxName('Lame'), 'Lame');
  });
});

suite('Findings persistence', () => {
  test('findings are saved to and reloaded from findings.json', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'htb-findings-'));
    try {
      const store = join(dir, '.htb', 'findings.json');
      const a = new EnumerationProvider();
      await a.attach(store);
      const added = await importOutputToFindings(
        '\x1b[32m22/tcp open  ssh OpenSSH 8.2\x1b[0m\r\n80/tcp open http nginx\n',
        a,
      );
      assert.strictEqual(added, 2);
      assert.strictEqual(await importOutputToFindings('22/tcp open ssh OpenSSH 8.2\n', a), 0);
      await new Promise((r) => setTimeout(r, 50));
      const saved = JSON.parse(await readFile(store, 'utf-8')) as unknown[];
      assert.strictEqual(saved.length, 2);

      const b = new EnumerationProvider();
      await b.attach(store);
      assert.strictEqual(b.findings.length, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('stripAnsi removes colour codes', () => {
    assert.strictEqual(stripAnsi('\x1b[1;32mopen\x1b[0m\r'), 'open');
  });
});
