# Setting it up

## What you need

- A computer that stays on, with [Docker](https://docs.docker.com/engine/install/) and its
  Compose plugin.
- A domain name that points to that computer, such as `cloud.example.com`.
- Ports 80 and 443 open to the internet.

Without the last two, see [Without a public address](#without-a-public-address).

## Steps

### 1. Download the files

In an empty folder:

```sh
curl -LO https://github.com/LaunchLeg/cloud/releases/latest/download/compose.yaml
curl -Lo .env https://github.com/LaunchLeg/cloud/releases/latest/download/env.example
```

`compose.yaml` says what to run, and you don't have to change it. `.env` has your
settings. Run every later command in this folder.

### 2. Fill in `.env`

Two settings are required:

```sh
DOMAIN=cloud.example.com     # your domain, without https://
POSTGRES_PASSWORD=...        # a long random one: openssl rand -hex 32
```

The rest can wait: [Settings](settings.md) lists it.

### 3. Start the server

```sh
docker compose up -d
```

This starts three containers: the server, its PostgreSQL database, and
[Caddy](https://caddyserver.com/), which gets and renews the HTTPS certificate by itself.

### 4. Make the owner's account

```sh
docker compose logs cloud
```

The log has a link. Open it and choose a username: this account is the **owner**, who
manages the server. The link works once, for 24 hours. If it expired, run
`docker compose restart cloud` and look at the log again: until there is an owner, each
start prints a new one.

### 5. Connect the launcher

In **Launcher settings → General → Cloud**, enter `https://<your domain>` and choose
**Connect**. Your browser opens to approve it.

Next: [add other people](people.md), and [set up backups](maintenance.md#back-it-up).

## Without a public address

The launcher only connects over HTTPS (plain HTTP works for `localhost` alone). If
Tailscale or a proxy of your own provides it, run the server without Caddy:

1. Download one more file, beside `compose.yaml`:

   ```sh
   curl -LO https://github.com/LaunchLeg/cloud/releases/latest/download/compose.proxy.yaml
   ```

2. Add this to `.env`:

   ```sh
   COMPOSE_PATH_SEPARATOR=,
   COMPOSE_FILE=compose.yaml,compose.proxy.yaml
   #LOCAL_PORT=8080      # another port, if something else uses 8080
   ```

3. Set `DOMAIN` and send traffic to the server, in one of the two ways below.

4. Go on from [step 3](#3-start-the-server) above.

The server now answers on `127.0.0.1:8080`, which only this computer can reach.

### Tailscale

Set `DOMAIN=<machine>.<tailnet>.ts.net`, then run:

```sh
tailscale serve --bg 8080
```

Only computers in your tailnet can connect.

### Your own proxy

Set `DOMAIN` to the address people will type, and have the proxy send its traffic to
`127.0.0.1:8080`. It has to send the `X-Forwarded-For` header:
[why](signing-in.md#behind-a-proxy).

## When it doesn't work

| What you see | What to check |
| --- | --- |
| `Set DOMAIN in .env` or `Set POSTGRES_PASSWORD in .env` | The setting is empty, or you are in another folder than `.env` |
| `The configuration is not valid` in the log | The lines below it name each wrong setting |
| The address doesn't open, or has no certificate | That the domain points to this computer and ports 80 and 443 are open. `docker compose logs caddy` says what Caddy is missing |
| The launcher refuses the address | That it starts with `https://` |
| No link in the log | There is an owner already. [Get back in](maintenance.md#get-back-in) as the owner |
