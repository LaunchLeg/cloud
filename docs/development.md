# Development

## Run it

You need Node.js 22.18 or newer and Yarn 1. Docker and a database aren't needed:
PostgreSQL runs inside Node (PGlite).

```sh
yarn            # install the packages
yarn dev        # the server, on port 8790; prints the owner's link
yarn dev:web    # the panel, on http://localhost:5174
```

The panel there has LaunchLeg's look: a [brand's](branding.md) is only in what
`yarn build` and `yarn start` serve.

Run both, in two terminals. The data is in `data/dev`: delete that folder to start over.

To run the real containers from your copy, save `.env.example` as `.env`, fill it in, and
use `docker compose up -d --build`.

## Check it

```sh
yarn verify     # types, lint, migrations, tests and a build
yarn format     # fixes formatting
```

The tests use PGlite and a local folder. To run them on the real thing:

```sh
TEST_DATABASE_URL=postgres://postgres:test@localhost/postgres yarn test
TEST_S3=1 S3_ENDPOINT=... S3_BUCKET=... yarn test test/storage.test.ts
```

## Change the database

Edit `server/db/schema.ts`, run `yarn db:generate`, and commit the migration it makes.

## Where things are

| Folder | What is in it |
| --- | --- |
| `server/routes/` | The API, in three parts. `v1`: for launchers, with a device's token. `panel`: for the panel, with a cookie. `admin`: the owner's part of the panel |
| `server/services/` | Everything the server does, and its queries |
| `server/oauth.ts` | Signing in with accounts elsewhere: a provider is an entry here |
| `server/storage/` | Where files are kept: `local`, `s3` |
| `server/db/` | The database's schema and migrations |
| `shared/` | What requests may hold, checked on both sides |
| `web/` | The panel, in React. `web/src/theme.css` is the launcher's look, copied from its `src/app.css`: when variables are added there, bring them over |
| `web/src/locales/` | The texts of the pages before someone is signed in, in every language the launcher has. Keys are sorted. The rest of the panel is in English only |
| `test/` | The tests |

## Release it

1. Raise the version in `package.json`.
2. On GitHub, start **Release** under **Actions**.

It runs **Checks**, puts the image for x64 and ARM on ghcr.io, and makes the tag and the
release. Both workflows start only by hand.

## The banner

`docs/images/banner.svg` is the launcher's banner with other words. All text in it is
outlines, so no font is needed. The
[brand rules](https://github.com/LaunchLeg/launcher/blob/main/branding/launchleg/README.md)
are with the launcher.
