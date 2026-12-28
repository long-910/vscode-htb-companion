# Manual Test Checklist (before a release)

Automated tests cover the API client, parsers, flag validation, templates, SSH config merging and
HTML escaping. These need a real HTB account and run on your machine:

## Sign-in
- [ ] `HTB: Sign In` with a fresh App Token → profile appears, status bar shows your name
- [ ] Reload the window → still signed in
- [ ] `HTB: Sign Out` → all views show "Sign in…"

## Machines
- [ ] Machines / Retired Machines / Starting Point lists load; "Load more…" pages retired machines
- [ ] ▶ Spawn on a machine → IP appears in Active Machine within ~1–2 minutes (free and VIP accounts)
- [ ] Spawn a second machine while one runs → asked to terminate the first
- [ ] Reset and Terminate from the Active Machine view
- [ ] Open Box Workspace → folder created, window opens it, `echo $HTB_TARGET` prints the IP

## VPN (per OS)
- [ ] Linux with polkit: password dialog, status bar `VPN: <server>`
- [ ] Linux without polkit (`htb.vpn.elevationStrategy = sudo`): password typed in "HTB VPN" terminal
- [ ] macOS: admin dialog; disconnect asks for the password again
- [ ] Windows: UAC prompt; disconnect works
- [ ] Opening a box workspace (window reload) keeps the VPN connected and the status bar re-attaches

## Enumeration & writeup
- [ ] `nmap -sCV <ip>` in the integrated terminal → ports appear in Enumeration
- [ ] Import an nmap XML, a gobuster and an ffuf JSON file
- [ ] Reload → findings are still there
- [ ] Enumeration Map renders; Copy Mermaid works
- [ ] Draft Writeup fills placeholders and keeps your own text
- [ ] Export Writeup on an active box warns about the retired-only rule

## Flags, AI, Sherlocks, Pwnbox
- [ ] Submit a correct user flag (32 hex) → 🎉 and the flag shows as owned; a wrong flag → "Flag rejected"
- [ ] AI Suggest Next Step with Copilot Chat signed in; `htb.ai.confirmBeforeSend` shows the masked text
- [ ] Sherlocks list loads (active + retired); Download Files opens the browser download
- [ ] Configure Pwnbox SSH (VIP) writes one `htb-pwnbox` block to `~/.ssh/config`

## Package
- [ ] `npx vsce package` has no warnings; install the VSIX in a clean profile (`code --profile Test`)
