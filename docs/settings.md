# Settings

Settings are in `.env`, next to `compose.yaml`. After a change, run:

```sh
docker compose up -d
```

[.env.example](../.env.example) has all of them, ready to uncomment.

## The server

| Setting | Default | What it is |
| --- | --- | --- |
| `DOMAIN` | required | The address people type, without `https://` |
| `POSTGRES_PASSWORD` | required | The database's password. Set it before the first start: changing it here later doesn't change it in the database |
| `CLOUD_VERSION` | the newest | The [version to stay on](maintenance.md#stay-on-one-version) |
| `CLOUD_NAME` | `LaunchLeg Cloud` | What the [panel calls itself](branding.md#give-it-your-launchers-look) |
| `LAUNCHER_SCHEME` | any launcher | The [one launcher](branding.md#let-only-one-launcher-connect) that can connect |
| `COMPOSE_FILE`, `COMPOSE_PATH_SEPARATOR`, `LOCAL_PORT` | | For running [without a public address](setup.md#without-a-public-address) |

## Limits for saves

| Setting | Default | What it is |
| --- | --- | --- |
| `QUOTA_MB` | `5120` | Space for each person, in MB |
| `MAX_BACKUP_MB` | `1024` | The largest backup, in MB. 5000 at most |
| `KEEP_BACKUPS` | `10` | How many backups of each version of a game are kept |
| `TOTAL_MB` | no limit | Space for everyone together, in MB. Once it is full, nobody can back up until something is deleted |

These are only the defaults. The owner can change them in the panel, under **Manage the
server → Settings**, and give one person their own space on that person's page.

## New accounts

| Setting | Default | What it is |
| --- | --- | --- |
| `REGISTRATION` | `invite` | `invite`: only people the owner invites. `open`: [anyone](people.md#let-anyone-join) |
| `PRIVACY_URL` | none | The address of your privacy policy, shown before someone makes an account. Needed for `open` |
| `TERMS_URL` | none | The address of your terms, shown the same way |
| `MAX_ACCOUNTS` | no limit | With `open`, how many accounts there can be. People you add or invite count, but are never refused |
| `ACCOUNTS_PER_ADDRESS` | `5` | With `open`, how many accounts one address can make in a day. `0` is no limit. See [Behind a proxy](signing-in.md#behind-a-proxy) |
| `INACTIVE_MONTHS` | never | After how many months an [account nobody uses](people.md#delete-accounts-nobody-uses) is deleted with its saves. 3 to 120 |

The owner can change `REGISTRATION` and `MAX_ACCOUNTS` in the panel too, under **Manage the server → Settings**. What
they choose there counts over these.

## Ways to sign in

`PASSWORDS`, `DISCORD_*`, `GOOGLE_*`, `GITHUB_*` and `OIDC_*`: see
[Signing in](signing-in.md).

## Files in S3

Save backups are kept in a Docker volume, `/data` in the container. They can be in an
S3-compatible service instead, such as AWS, Cloudflare R2, Backblaze B2, MinIO or
SeaweedFS:

```sh
STORAGE=s3
S3_ENDPOINT=https://s3.example.com
S3_REGION=auto
S3_BUCKET=saves
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

| Setting | Default | What it is |
| --- | --- | --- |
| `STORAGE` | `local` | `local` or `s3` |
| `S3_ENDPOINT` | AWS | The service's address. Leave it out for AWS |
| `S3_REGION` | `us-east-1` | The bucket's region |
| `S3_BUCKET` | | The bucket's name |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | | The key to it |
| `S3_PREFIX` | | A folder in the bucket |
| `S3_FORCE_PATH_STYLE` | `false` | `true` for MinIO and Garage |

Keep the bucket private: files always go through the server. It checks the storage when
it starts, and doesn't start if it can't write there.

### Move the files to S3

1. Set the `S3_*` values in `.env`, but not `STORAGE` yet.
2. Stop the server and copy the files:

   ```sh
   docker compose stop cloud
   docker compose run --rm cloud node server/cli.ts storage-copy s3
   ```

3. Set `STORAGE=s3` in `.env`, and start it again:

   ```sh
   docker compose up -d
   ```

Every file is copied and checked, and none is deleted. To move back, use
`storage-copy local` and `STORAGE=local`.

## Secrets from a file

The server can read any of its settings from a file, named by the same setting with
`_FILE` at the end. `compose.yaml` doesn't pass these on from `.env`, so add them in a
`compose.override.yaml` beside it:

```yaml
services:
  cloud:
    environment:
      S3_SECRET_ACCESS_KEY_FILE: /run/secrets/s3
    secrets: [s3]

secrets:
  s3:
    file: ./s3-secret.txt
```

The server doesn't run as root, so the file has to be readable by user 1000. If `.env` sets
`COMPOSE_FILE`, add `compose.override.yaml` to its list.
