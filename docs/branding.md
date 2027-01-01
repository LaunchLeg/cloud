# A server for one launcher

A launcher can be built under [another name](https://github.com/LaunchLeg/launcher/blob/main/docs/branding/README.md),
with its own look and games. A server can belong to such a launcher.

## Give it your launcher's look

The panel can have your launcher's theme, fonts, logo and a name of its own.

1. In your copy of the launcher, run:

   ```sh
   yarn cloud-theme --brand acme
   ```

2. Copy the folder it makes, `cloud-brand/`, to the server, beside `compose.yaml`, and call
   it `brand`.
3. Add a `compose.override.yaml` beside it:

   ```yaml
   services:
     cloud:
       volumes: ["./brand:/brand:ro"]
   ```

   If `.env` sets `COMPOSE_FILE`, add `compose.override.yaml` to its list.
4. Set the name in `.env`:

   ```sh
   CLOUD_NAME=Acme Cloud
   ```

5. Run `docker compose up -d --force-recreate cloud`. Do so after each change of the folder
   too: the server reads it when it starts.

The panel shows your brand's theme, not one that a player picked for their own launcher.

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

## Let your launcher connect only here

In the launcher's `brand.env`:

```sh
BRAND_CLOUD_URL=https://cloud.example.com
```

Players then get a **Sign in** button in place of the address field. Build and release the
launcher again for it to count. To let them make accounts on their own, see
[Let anyone join](people.md#let-anyone-join).
