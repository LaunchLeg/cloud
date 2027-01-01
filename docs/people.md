# People

Nobody can make an account on their own, unless you [let anyone join](#let-anyone-join):
each one starts with the owner.

## Add someone

In the panel, open **Manage the server → People → Add someone**, and choose one of two ways:

| | **Create their account** | **Send an invitation** |
| --- | --- | --- |
| Who chooses the username | You | They |
| What you send them | A username and password, or a sign-in link | A link that makes one account |
| How long it works | A sign-in link: 24 hours. A temporary password: 7 days | 1, 7 or 30 days, as you choose |

A **temporary password** has to be replaced at the first sign-in, before anything else
works. Giving passwords needs [`PASSWORDS=true`](signing-in.md#passwords).

Links and passwords are shown once. Send them privately: whoever opens a link first gets
the account.

## Let anyone join

For a server open to people you don't know:

1. Turn on [Discord, Google, GitHub](signing-in.md#discord-google-and-github) or
   [your own OpenID Connect server](signing-in.md#your-own-openid-connect-server). People
   make their account with one of these. A password alone isn't enough: the server knows
   no email addresses, so only you could replace a forgotten one.
2. Write a privacy policy, and set its address in `.env` as `PRIVACY_URL`. You keep what
   people play and their saves, and can read all of it: say so, and what you do with it.
   Terms can go in `TERMS_URL`.
3. In the panel, open **Manage the server → Settings → New accounts** and choose
   **Anyone**. Or set `REGISTRATION=open` in `.env`.

Someone new then chooses **Connect** in their launcher, signs in with that account, and
picks a username. Invitations still work.

Choose **Only people you invite** to close it again, at once. Accounts already made stay.

> [!WARNING]
> Each new account can fill its whole [space](settings.md#limits-for-saves), 5 GB unless
> you change it. Set these limits before you open the server.

For example, 500 MB for each person, 5 backups of each version of a game, and 100 GB and
1000 accounts at most:

```sh
QUOTA_MB=500
KEEP_BACKUPS=5
TOTAL_MB=100000
MAX_ACCOUNTS=1000
```

One address can make 5 accounts in a day. If your server is
[behind two proxies](signing-in.md#behind-a-proxy), change that with
[`ACCOUNTS_PER_ADDRESS`](settings.md#new-accounts).

## Delete accounts nobody uses

`INACTIVE_MONTHS=12` in `.env` deletes an account that nobody used for 12 months, with all
its saves. Nobody can get them back. Without the setting no account is ever deleted.

- Any use counts: opening the panel, or a connected launcher that reaches the server.
- Your own account and suspended ones stay.
- The server counts from the day it was updated to a version that has this setting, and
  deletes for the first time once it has been up for a day.
- People see the term before they make an account and under **Account**, but get no message
  before it ends: the server has nobody's e-mail address. Tell the people who have an
  account already before you turn it on.

## Add another computer

Each person does this on their own:

1. On the new computer, enter the server's address in **Launcher settings → General →
   Cloud** and choose **Connect**. The browser asks to sign in.
2. Where they are already signed in, open the panel and choose **Devices → Get a code**.
3. Type the code on the new computer. It works once, for 5 minutes.

Not signed in to the panel anywhere? **Open panel** in a connected launcher opens it. If
there is no connected launcher either, the owner can make them a **Sign-in link**.

## What everyone can do

The panel shows each person their own things:

- **Saves:** their save backups.
- **Library:** what is synced besides saves, and its earlier versions.
- **Devices:** the connected launchers. Disconnect a lost computer here.
- **Account:** their name, [ways to sign in](signing-in.md), and deleting the account.

### Going back to an earlier library

The server keeps the last 10 versions of a library, and the last one of each day for 2
weeks. Before going back to one, **Library** lists what would change.

- Play time is never taken away.
- Launchers take the change in the next time they sync.
- A registry that comes back still has to be added in each launcher.

## What the owner can do

**Manage the server** is for the owner alone:

- **Overview:** how full the server is, and who uses the most.
- **People:** each person's space, launchers and saves. A person's page is also where you
  rename them, reset a forgotten password, make a sign-in link, and suspend or delete
  the account.
- **Settings:** the [limits](settings.md#limits-for-saves), and who can make an account.

The owner can download and delete anybody's saves, and sign in as anyone. Tell the
people you invite.
