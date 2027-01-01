<p align="center">
  <img src="docs/images/banner.svg" alt="LaunchLeg Cloud: your saves and settings, on all your computers" width="100%">
</p>

<p align="center">
  A small server you run yourself for the <a href="https://github.com/LaunchLeg/launcher">LaunchLeg</a> game launcher.<br>
  Play on one computer, and go on where you left off on another.
</p>

<p align="center">
  <a href="docs/setup.md">Set it up</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="https://github.com/LaunchLeg/cloud/releases">Releases</a> ·
  <a href="https://launchleg.simonb50.xyz/">Website</a>
</p>

---

Nobody runs a LaunchLeg Cloud for everybody. You set one up for yourself, and can
invite friends and family to it.

- **Joining someone's server?** You don't need anything from here. Open the invitation
  link they sent you, then follow
  [Cloud](https://github.com/LaunchLeg/launcher/blob/main/docs/guide/cloud.md) in the
  launcher's guide.
- **Running your own?** Read on: it takes one domain name and a few commands.

## What it does

- **Keeps save backups.** The launcher sends one each time you stop playing, and offers
  the newest when you play somewhere else.
- **Syncs the launcher.** Settings, registries, favourites, collections and play time are
  the same on every computer.
- **Goes back in time.** Restore an earlier save, or an earlier version of your library.
- **Stays private.** Nobody can make an account without an invitation from you, unless
  you [let anyone join](docs/people.md#let-anyone-join).
- **Is easy to sign in to.** One-time links and codes always work. Passwords, Discord,
  Google, GitHub and OpenID Connect are there if you turn them on.
- **Is small.** One container and PostgreSQL, with files on a disk or in an S3 bucket.

> [!IMPORTANT]
> What is stored is not end-to-end encrypted. Whoever runs the server can read it, and
> can sign in as anyone on it. Only join a server whose owner you trust.

## Get started

You need a computer with [Docker](https://docs.docker.com/engine/install/), and a domain
name that points to it, with ports 80 and 443 open. No public address?
[Use Tailscale or your own proxy](docs/setup.md#without-a-public-address).

1. **Download the two files** into an empty folder:

   ```sh
   curl -LO https://github.com/LaunchLeg/cloud/releases/latest/download/compose.yaml
   curl -Lo .env https://github.com/LaunchLeg/cloud/releases/latest/download/env.example
   ```

2. **Open `.env`** and set `DOMAIN` and `POSTGRES_PASSWORD`.

3. **Start it,** and look at its log:

   ```sh
   docker compose up -d
   docker compose logs cloud
   ```

4. **Open the link from the log** and choose a username. This is the owner's account.

5. **Connect the launcher.** In **Launcher settings → General → Cloud**, enter
   `https://<your domain>` and choose **Connect**.

[Setting it up](docs/setup.md) explains each step, and what to check when one doesn't work.

## Documentation

| I want to... | Read |
| --- | --- |
| Set up the server | [Setting it up](docs/setup.md) |
| Add people and manage their accounts | [People](docs/people.md) |
| Turn on passwords, Discord, Google, GitHub or OpenID Connect | [Signing in](docs/signing-in.md) |
| Change limits, or keep files in S3 | [Settings](docs/settings.md) |
| Back it up, move it or update it | [Maintenance](docs/maintenance.md) |
| Work on the code | [Development](docs/development.md) |

## License

[MIT](LICENSE)
