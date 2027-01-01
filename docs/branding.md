# A server for one launcher

A launcher can be built under [another name](https://github.com/LaunchLeg/launcher/blob/main/docs/branding/README.md),
with its own look and games. A server can belong to such a launcher.

## Let only one launcher connect

```sh
LAUNCHER_SCHEME=acme
```

It is the launcher's `BRAND_SCHEME`: what its links start with. Other launchers are then
told that this server isn't for them.

**Set it if your launcher isn't LaunchLeg.** Someone has one library on a server, whatever
they connect. With two different launchers, the settings and collections of one would end
up in the other.

Launchers connected before you set it stay connected: people disconnect them under
**Devices**. A launcher run with `yarn tauri dev` has links of its own, with `-dev` at the
end, so use `acme-dev` to try it.
