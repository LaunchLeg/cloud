# People

Nobody can make an account on their own: each one starts with the owner.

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
- **Settings:** the [limits for saves](settings.md#limits-for-saves).

The owner can download and delete anybody's saves, and sign in as anyone. Tell the
people you invite.
