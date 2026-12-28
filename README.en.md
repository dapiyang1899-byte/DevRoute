# DevRoute

**A fixed local proxy entry point for Windows 11 + WSL2 developers: existing connections stay put, new connections follow the newly selected route.**

[中文说明](README.md)

## Why this exists

I run a physical retail business in Chengdu, China, and build products with AI tools at the same time. My work depends on stable overseas connectivity — AI chats, code hosting, package registries, cloud services. One dropped long-lived connection can mean redoing a whole stretch of work.

None of my routes is reliable all the time: subscription lines get shaky at peak hours and auto-switching kills live connections; a self-hosted cloud node can have its TCP traffic interfered with until it times out, and changing ports does not save it; UDP-based nodes are fast and loss-tolerant but not ideal for everything; and Windows terminals, WSL2, and GUI clients each keep their own proxy settings.

DevRoute is the fix I built for myself: **one fixed loopback entry point (`127.0.0.1:17980`) for every dev tool, with route switching happening behind it.** Connections already established stay pinned to their original upstream; only new connections use the newly selected route. Switching no longer means disconnecting.

## What it does

- One loopback entry shared by Windows and WSL2 in mirrored networking mode;
- Manual or automatic switching between local upstreams: main client, Clash Verge GUI, an independent node pool, and a self-hosted single node;
- Health checks every minute against GitHub and PyPI through the current route; automatic failover requires **three consecutive rounds where both targets fail**, and a backup is only accepted if both targets pass — otherwise the current route is kept;
- No automatic switch-back after recovery, so routes do not flap;
- Loopback-only by default; never modifies system proxy, registry, startup items, or WSL config; no DNS/UDP/TUN takeover.

DevRoute does **not** provide nodes, subscriptions, cloud servers, or any guarantee of route quality. Bring your own lawful network service; DevRoute only switches between your own routes without interrupting work in progress.

## Quick start

Requirements: Windows 11 with WSL2 mirrored networking, Node.js 22+, built-in `curl.exe`, and a main client offering an HTTP CONNECT mixed proxy on local port 7890. Optional: Clash Verge Rev (for pool/self-hosted modes), an Ubuntu-22.04 WSL distro with Python 3 and PyYAML.

1. Double-click `DevRoute.cmd`;
2. Press `5` to probe all routes;
3. Press `W` for a Windows PowerShell dev terminal or `L` for WSL — both start with proxy environment variables pointing at the fixed entry;
4. Open a second menu window to switch routes without closing working terminals.

Ports can be overridden with `DEVROUTE_GATEWAY_PORT`, `DEVROUTE_MAIN_PORT`, `DEVROUTE_VERGE_PORT`, `DEVROUTE_POOL_PORT`, and `DEVROUTE_PRIVATE_PORT`.

Import a self-hosted single node with `Import.cmd` (a YAML file whose top level is a `proxies` list with exactly one entry; common ss/trojan/vless/vmess/hysteria2/tuic configs). Credentials must be present and certificate verification must not be disabled; top-level rules, DNS, scripts, and controllers are discarded. Local state lives in `%LOCALAPPDATA%\DevRoute`; `private.yaml` contains plaintext client credentials — protect it and never commit it.

## Verify

```bash
node --test test.cjs
```

Offline tests cover the three-round failover rule, refusal to switch to an unhealthy backup, connection pinning, and port-config fallback.

## License

MIT. See [LICENSE](LICENSE).
