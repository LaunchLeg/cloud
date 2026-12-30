# LaunchLeg Cloud

A small server you run yourself for the [LaunchLeg](https://github.com/LaunchLeg/launcher)
launcher. It keeps save backups, settings, registries, collections and play time,
so they follow you and the people you invite to other computers.

- **Simple to join.** People sign in with one-time links and, if you turn them on, passwords or Discord, Google, GitHub and OpenID Connect.
- **Yours.** One container, PostgreSQL, and files on a disk or in an S3 bucket.
- **Invitation only.** Nobody can make an account without a link from you.

What is stored is not end-to-end encrypted: whoever runs the server can read it.

## Set it up

You need Docker and a domain name that points to the server, with ports 80 and
443 open. Caddy gets the HTTPS certificate by itself.

```sh
curl -LO https://github.com/LaunchLeg/cloud/releases/latest/download/compose.yaml
curl -Lo .env https://github.com/LaunchLeg/cloud/releases/latest/download/env.example
# set DOMAIN and POSTGRES_PASSWORD in .env, then:
docker compose up -d
docker compose logs cloud
```

The log has a link that makes the **owner's** account. Open it and choose a
username. The link works once, for 24 hours; until there is an owner, each
restart prints a new one.

Then, in the launcher: **Launcher settings → General → Cloud**, enter
`https://<your domain>` and choose **Connect**.

### Without a public address

Launchers only connect over HTTPS (plain HTTP works for `localhost` alone). When
something else provides it, leave Caddy out: put
[compose.proxy.yaml](https://github.com/LaunchLeg/cloud/releases/latest/download/compose.proxy.yaml)
beside `compose.yaml` and add this to `.env`. The server then answers on port 8080 of
this computer alone.

```sh
COMPOSE_PATH_SEPARATOR=,
COMPOSE_FILE=compose.yaml,compose.proxy.yaml
#LOCAL_PORT=8080      # if something else uses 8080
```

`DOMAIN` is always the address people type, without `https://`:

- **Tailscale:** `DOMAIN=<machine>.<tailnet>.ts.net`, then `tailscale serve --bg 8080`.
- **Your own proxy:** send its traffic for `DOMAIN` to `127.0.0.1:8080`.

## People

The owner adds others in the panel, under **People**, **Add someone**:

- **Create their account:** you choose the username, their space and how they sign
  in the first time, with a password you give them or a one-time link. A temporary
  password has to be replaced at the first sign-in, before anything else works,
  and stops working after 7 days if nobody used it.
- **Send an invitation:** a link that makes one account, within 1, 7 or 30 days.
  They choose their own username and password.

Giving passwords needs `PASSWORDS=true` (see below). The owner can later rename
someone, or reset a forgotten password, on that person's page.

To add another computer, choose **Get a code** under **Devices** where you are
signed in, and type it on the other one. It works once, for 5 minutes. Someone who
isn't signed in anywhere opens the panel from their connected launcher, or gets a
**Sign-in link** from the owner, under **People**.

The panel has two sides. The first is everyone's own: saves, devices, account.
**Manage the server** is the owner's: how full the server is, each person's space,
launchers and saves, suspending and deleting accounts, and the server's limits.
The owner can download and delete anybody's saves there.

### Library and settings

**Library** shows what the launchers sync besides saves: play time, favourites,
collections, registries and launcher settings. The server keeps the last 10
versions, and the last one of each day for 2 weeks. Going back to one lists what it
would change first, never takes play time away, and reaches the launchers the next
time they sync. A registry that comes back still has to be added in each launcher.

### Passwords and other accounts

One-time links and codes always work. These are off until you set them in `.env`:

- **Passwords:** `PASSWORDS=true`. After 10 wrong ones a username's password stops
  working for 15 minutes; links, codes and linked accounts still do.
- **Discord, Google, GitHub:** register an application with them and set its
  `..._CLIENT_ID` and `..._CLIENT_SECRET`.
- **Your own server** (Authentik, Keycloak and others): `OIDC_ISSUER`,
  `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, and `OIDC_NAME` for the button.

The redirect address to register is
`https://<your domain>/api/panel/oauth/<provider>/callback`, where the provider is
`discord`, `google`, `github` or `oidc`.

People then add a password or link an account in the panel, under **Account**. A
linked account never makes a new account here: that still takes an invitation.
Someone who forgot their password gets a new one or a sign-in link from the owner.
After using the link they can set a new password within 10 minutes.

Your proxy has to send `X-Forwarded-For`, as Caddy and `tailscale serve` do, or wrong
passwords are only counted by username. Behind two proxies, such as Cloudflare in
front of Caddy, everyone may count as one address: 50 wrong ones in 15 minutes then
stop passwords for all.

**A sign-in link is that person's account**: whoever opens it is signed in as
them. The owner can make one for anybody, so only join a server whose owner you
trust, and only send links privately.

Locked out as the owner:

```sh
docker compose exec cloud node server/cli.ts login-link <username>
```

## Settings

Set them in `.env`; [.env.example](.env.example) lists them all. The limits for
saves (`QUOTA_MB`, `MAX_BACKUP_MB`, `KEEP_BACKUPS`) are defaults: the owner can
change them in the panel, under **Manage the server**, and give each person
their own space under **People**. A secret can come from a file instead:
`S3_SECRET_ACCESS_KEY_FILE=/run/secrets/s3`.

### Files in S3

Save backups are in the `/data` volume unless `STORAGE=s3`. Any S3-compatible
service works (AWS, Cloudflare R2, Backblaze B2, MinIO, SeaweedFS):

```sh
STORAGE=s3
S3_ENDPOINT=https://s3.example.com   # leave out for AWS
S3_REGION=auto
S3_BUCKET=saves
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Keep the bucket private: files always go through this server. It checks the
storage when it starts, and doesn't start when it can't write there.

To move from one to the other, set the `S3_*` values but not `STORAGE` yet, then:

```sh
docker compose stop cloud
docker compose run --rm cloud node server/cli.ts storage-copy s3   # or: local
# set STORAGE=s3 in .env
docker compose up -d
```

It copies and checks every file, and deletes none.

## Back it up

Keep the database and the files (the `/data` volume, or the bucket):

```sh
docker compose exec -T db pg_dump -U cloud -Fc cloud > cloud.dump
docker compose exec -T cloud tar -C /data -c . > files.tar
```

To restore on a new server:

```sh
docker compose up -d --wait db
docker compose exec -T db pg_restore -U cloud -d cloud --clean --if-exists < cloud.dump
docker compose up -d --wait
docker compose exec -T cloud tar -C /data -x < files.tar
```

## Update it

```sh
docker compose pull
docker compose up -d
```

The database is brought up to date when the server starts, and an older version may
not read it afterwards: [back it up](#back-it-up) first. To choose when a new version
comes, set `CLOUD_VERSION` in `.env`. The
[releases](https://github.com/LaunchLeg/cloud/releases) say what changed. **A new major version
of PostgreSQL** can't read the old one's files: dump the database, remove its
volume, change the image's version and restore the dump.

## Develop

Node 22.18 or newer and Yarn 1. No Docker or database needed: development and
the tests run PostgreSQL inside Node (PGlite).

```sh
yarn
yarn dev        # the server, on port 8790; prints the owner's link
yarn dev:web    # the panel, on http://localhost:5174
yarn verify     # types, lint, tests, migrations and a build
```

After a change to `server/db/schema.ts`, run `yarn db:generate` and commit the
migration. Tests that need the real thing:

```sh
TEST_DATABASE_URL=postgres://postgres:test@localhost/postgres yarn test
TEST_S3=1 S3_ENDPOINT=... S3_BUCKET=... yarn test test/storage.test.ts
```

| Folder | What is in it |
| --- | --- |
| `server/routes/` | `v1`: what launchers use, with a device's token. `panel`: what the page uses, with a cookie. `admin`: the owner's part of it |
| `server/oauth.ts` | Signing in with accounts elsewhere: a provider is an entry here |
| `server/services/` | Everything the server does, and its queries |
| `server/storage/` | Where files are: `local`, `s3` |
| `shared/` | What requests may hold, checked on both sides |
| `web/` | The panel, in React |

**From source:** `docker compose up -d --build` in a copy of the repository, with
`.env.example` as `.env`.

**Release:** raise the version in `package.json`, then start **Release** under
**Actions** on GitHub. It runs **Checks**, puts the image for x64 and ARM on ghcr.io, and
makes the tag and the release. Both workflows start only by hand.

## License

[MIT](LICENSE)
