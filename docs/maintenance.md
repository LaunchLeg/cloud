# Maintenance

Run these commands in the folder with `compose.yaml` and `.env`.

## Back it up

There are two things to keep, and a copy of `.env`:

```sh
# the database: accounts, libraries, the list of saves
docker compose exec -T db pg_dump -U cloud -Fc cloud > cloud.dump

# the files: the saves themselves
docker compose exec -T cloud tar -C /data -c . > files.tar
```

With [files in S3](settings.md#files-in-s3), back up the bucket in place of the second one.

Keep the copies on another computer.

## Restore it

On a new server, put `compose.yaml`, `.env` and the two backups in one folder, then:

```sh
# 1. start only the database, and fill it
docker compose up -d --wait db
docker compose exec -T db pg_restore -U cloud -d cloud --clean --if-exists < cloud.dump

# 2. start the rest, and put the files back (not with S3)
docker compose up -d --wait
docker compose exec -T cloud tar -C /data -x < files.tar
```

If the domain stays the same, point it to the new server and the launchers go on as before.

## Update it

[Back it up](#back-it-up) first: the new version changes the database when it starts, and
an older one may not read it afterwards. [Releases](https://github.com/LaunchLeg/cloud/releases)
say what changed, and whether there is a new `compose.yaml`.

1. If there is, get it. This replaces yours, so keep changes of your own in a
   `compose.override.yaml`. Your `.env` stays as it is:

   ```sh
   curl -Lo compose.yaml https://github.com/LaunchLeg/cloud/releases/latest/download/compose.yaml
   ```

2. Get the new version and start it:

   ```sh
   docker compose pull
   docker compose up -d
   ```

### Stay on one version

To choose when a new version comes, set `CLOUD_VERSION` in `.env`:

- `CLOUD_VERSION=0.2.0` stays on exactly that version.
- `CLOUD_VERSION=0.2` takes its fixes, but not 0.3.

### A new major version of PostgreSQL

It can't read the old version's files, so the database has to go out and back in:

1. [Back up](#back-it-up) the database, and check that `cloud.dump` isn't empty.
2. Remove the old database. **This deletes it**, and the dump is then the only copy:

   ```sh
   docker compose down
   docker volume rm launchleg-cloud_database
   ```

3. Change the version of the `postgres` image in `compose.yaml`.
4. Fill the new database, and start the rest:

   ```sh
   docker compose up -d --wait db
   docker compose exec -T db pg_restore -U cloud -d cloud --clean --if-exists < cloud.dump
   docker compose up -d
   ```

## Get back in

If the owner can't sign in, make a sign-in link on the server. It works once, for 24 hours:

```sh
docker compose exec cloud node server/cli.ts login-link <username>
```

It works for any username. For other people, the panel does the same under **People**.
