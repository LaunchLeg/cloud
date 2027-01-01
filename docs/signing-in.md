# Signing in

| Way | On from the start | Good for |
| --- | --- | --- |
| One-time link from the owner | Yes | The first sign-in, and when nothing else works |
| Code from another computer | Yes | Adding a computer |
| [Password](#passwords) | No | Signing in without another computer at hand |
| [Discord, Google, GitHub](#discord-google-and-github) | No | One click, with an account people already have |
| [Your own OpenID Connect server](#your-own-openid-connect-server) | No | Authentik, Keycloak and others |

To turn on the others, change `.env` as below and run `docker compose up -d`. People then
add a password or link an account in the panel, under **Account**.

> [!WARNING]
> A sign-in link **is** that person's account: whoever opens it is signed in as them.
> Only send links privately.

## Passwords

```sh
PASSWORDS=true
```

After 10 wrong passwords, a username's password stops working for 15 minutes. Links,
codes and linked accounts still work.

Someone who forgot their password gets a new one or a sign-in link from the owner. After
using the link, they can set a new password within 10 minutes.

## Discord, Google and GitHub

1. Register an application with the service.
2. Give it this redirect address, ending in `discord`, `google` or `github` in place of
   `<provider>`:

   ```text
   https://<your domain>/api/panel/oauth/<provider>/callback
   ```

3. Put the id and secret you got in `.env`:

   ```sh
   DISCORD_CLIENT_ID=...
   DISCORD_CLIENT_SECRET=...
   ```

   For the others: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, or `GITHUB_CLIENT_ID`
   and `GITHUB_CLIENT_SECRET`.

A linked account is only a way to sign in. It makes a new account here only if you
[let anyone join](people.md#let-anyone-join): otherwise that takes an invitation.

## Your own OpenID Connect server

The same as above, with `oidc` as the provider in the redirect address:

```sh
OIDC_ISSUER=https://id.example.com
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
OIDC_NAME=Example ID      # what the button says
```

`OIDC_ISSUER` has to be exactly what the server calls itself.

## Behind a proxy

The server also counts wrong passwords by the address they come from: after 50 in 15
minutes, passwords stop working for that address. If you
[let anyone join](people.md#let-anyone-join), it counts new accounts the same way. It learns the address from the
`X-Forwarded-For` header, which Caddy and `tailscale serve` send.

- **If your proxy doesn't send it,** wrong passwords are only counted by username, and
  new accounts not at all.
- **Behind two proxies,** such as Cloudflare in front of Caddy, everyone may look like one
  address. 50 wrong passwords from anyone then stop passwords for all, and after 5 new
  accounts nobody can make another that day. Set `ACCOUNTS_PER_ADDRESS=0` there.
