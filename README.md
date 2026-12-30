# Steam Card Farmer

Collects the remaining Steam trading card drops on your account. It tells Steam
you are playing a game, without installing or launching it.

![The Steam Card Farmer app, shown with made-up games](docs/screenshot.png)

## Use

Download the app for your system from this repository's Releases page, or run it
from source with [Node.js](https://nodejs.org) 22.12 or newer:

```sh
git clone https://github.com/GameExplorer/steam-card-farmer.git
cd steam-card-farmer
npm install
npm start
```

Press **Show QR code** and scan it with the Steam mobile app. Your password is
never entered into the program. Then:

- **Play all** runs every game at the same time.
- **Play** next to a game runs only that game until its cards have dropped.
  Pressing it on another game switches to that one.

Closing the window stops farming; minimise it to keep going.

### Opening the download

The builds are not signed with a paid certificate, so your system may warn you:

- **Windows:** choose *More info*, then *Run anyway*.
- **macOS:** try to open it once, then allow it under *System Settings > Privacy
  & Security*. Use the `arm64` file for Apple Silicon and `x64` for Intel.
- **Linux:** make the AppImage executable first (`chmod +x`).

### Build it yourself

`npm run dist` builds for the system you are on and puts the result in `dist/`.

To build for all three, push a version tag such as `v1.0.0`. GitHub Actions
builds each one and adds them to a draft release.

### Terminal only

For a machine without a desktop:

```sh
npm run cli -- --list    # check what is left to drop
npm run cli              # farm until nothing is left (Ctrl+C to stop)
```

| Option | Effect |
| --- | --- |
| `--list` | Show games with drops left, then exit |
| `--hours <n>` | Hours a game needs before it drops cards (default 3) |
| `--logout` | Delete the saved login |

Run either the app or the terminal version, not both at once.

## Your login

Signing in saves a token that gives access to your account. It is kept in your
user settings folder, never in the project folder:

| System | Folder |
| --- | --- |
| Linux | `~/.config/steam_farm` |
| Windows | `%APPDATA%\steam_farm` |
| macOS | `~/Library/Application Support/steam_farm` |

- The app encrypts it (`token.enc`) with the system keyring. On Linux without
  GNOME Keyring or KWallet this protection is weak.
- The terminal version stores it unencrypted (`token`), readable only by your
  user.
- The app takes over a login saved by the terminal version, so the terminal
  version asks you to sign in again afterwards.

**Sign out** deletes the token. To revoke it from Steam's side, deauthorize
devices in your Steam Guard settings.

## How it works

1. Reads your badge pages to find games with drops left.
2. Runs the games you chose, and checks for drops every 10 minutes or as soon as
   Steam reports a new item.
   - **Play all** runs them all at once. Steam allows 32 at a time, so with more
     than that they take turns.
   - **Play** on one game runs it alone. Cards tend to drop faster this way.
   - The terminal version runs games that have enough hours one after another. If
     none has, it runs up to 32 at once until one does.
3. Pauses while you play on this account elsewhere. If you start a game while it
   is running, Steam may warn that the account is in use; continue, and the
   farmer backs off until you finish.

Each drop is logged, and when a run ends it reports how many cards dropped and
how long the run took.

Many accounts get no drops until a game has about 3 hours on record. If yours
gets them right away, use `--hours 0` in the terminal version.

## Good to know

- Game pictures are loaded from Steam's image servers.
- Idling adds playtime to your profile.
- Automating playtime is not something Valve endorses. Similar tools have been in
  wide use for years, but use it at your own risk.
- Only the card drops that Steam still owes you can be farmed. Free games only
  drop cards after you spend money in them.

## Development

```sh
npm test
```

## License

[ISC](LICENSE). Not affiliated with or endorsed by Valve. Steam is a trademark of
Valve Corporation.
