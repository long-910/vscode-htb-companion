import * as assert from 'assert';
import { detectElevationStrategy, openvpnArgs, psEsc, shellEsc } from '../../services/vpn.js';

suite('VPN elevation strategy', () => {
  test('detectElevationStrategy returns a valid strategy', () => {
    const strategy = detectElevationStrategy();
    const valid = ['none', 'sudo', 'pkexec', 'osascript', 'windows-uac'];
    assert.ok(valid.includes(strategy), `Expected valid strategy, got: ${strategy}`);
  });

  test('strategy is platform-appropriate', () => {
    assert.strictEqual(detectElevationStrategy('win32'), 'windows-uac');
    assert.strictEqual(detectElevationStrategy('darwin'), 'osascript');
    const linux = detectElevationStrategy('linux');
    assert.ok(['sudo', 'pkexec', 'none'].includes(linux), `got ${linux}`);
  });
});

suite('VPN command building', () => {
  test('shellEsc quotes single quotes safely', () => {
    assert.strictEqual(shellEsc("a'b"), `'a'"'"'b'`);
    assert.strictEqual(shellEsc('/tmp/my vpn.ovpn'), `'/tmp/my vpn.ovpn'`);
  });

  test('psEsc doubles single quotes', () => {
    assert.strictEqual(psEsc("C:\\Users\\o'neil"), `'C:\\Users\\o''neil'`);
  });

  test('openvpnArgs adds --log only when following a log file', () => {
    assert.ok(!openvpnArgs('x.ovpn', false).includes('--log'));
    const withLog = openvpnArgs('x.ovpn', true);
    assert.ok(withLog.includes('--log'));
    assert.strictEqual(withLog[withLog.indexOf('--config') + 1], 'x.ovpn');
    assert.ok(withLog.includes('--writepid'));
  });
});
