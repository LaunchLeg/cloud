# Changelog

What changed for those who run a server and the people on it, the newest version first.
The release notes show a version's section, so write it for them: what they can do now,
and what they have to do to update.

## 0.2.0

A server can now be open to anyone, with limits that keep it from filling up, and can
have your launcher's look. Nothing changes for your people until you turn these on.

**To update:** back up, then get the new `compose.yaml` too. The old one doesn't pass the
new settings on. [How to update](https://github.com/LaunchLeg/cloud/blob/main/docs/maintenance.md#update-it)

- **Let anyone join:** people make their own account with Discord, Google, GitHub or your
  OpenID Connect server. It needs a privacy policy, set as `PRIVACY_URL`.
  [How to open a server](https://github.com/LaunchLeg/cloud/blob/main/docs/people.md#let-anyone-join)
- **Limits:** set the space for everyone together (`TOTAL_MB`), how many accounts there can
  be (`MAX_ACCOUNTS`), and how many one address can make in a day (`ACCOUNTS_PER_ADDRESS`).
- **Unused accounts:** `INACTIVE_MONTHS` deletes accounts nobody used for that many months,
  with their saves. It is off unless you set it.
- **Your launcher's look:** give the panel its theme, logo and name, and let only that
  launcher connect with `LAUNCHER_SCHEME`.
  [A server for one launcher](https://github.com/LaunchLeg/cloud/blob/main/docs/branding.md)
- **Languages:** the sign-in pages are in English, Italian, Polish and Russian.

## 0.1.0

The first release: a server that keeps saves, settings and libraries the same on several
computers, with a panel for its owner and the people they invite.
