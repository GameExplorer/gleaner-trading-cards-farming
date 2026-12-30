# Gleaner

Collects the Steam trading card drops on your account. It tells Steam
you are playing a game, without installing or launching it.


## Use

Download the app for your system:

| System | Download |
| --- | --- |
| Windows | [Gleaner-win-x64.exe](https://github.com/GameExplorer/gleaner-trading-cards-farming/releases/latest/download/Gleaner-win-x64.exe) |
| macOS (Apple Silicon) | [Gleaner-mac-arm64.dmg](https://github.com/GameExplorer/gleaner-trading-cards-farming/releases/latest/download/Gleaner-mac-arm64.dmg) |
| macOS (Intel) | [Gleaner-mac-x64.dmg](https://github.com/GameExplorer/gleaner-trading-cards-farming/releases/latest/download/Gleaner-mac-x64.dmg) |
| Linux | [Gleaner-linux-x86_64.AppImage](https://github.com/GameExplorer/gleaner-trading-cards-farming/releases/latest/download/Gleaner-linux-x86_64.AppImage) |

Your system may warn you the first time; see [Opening the download](#opening-the-download).
Older versions are on the [Releases page](https://github.com/GameExplorer/gleaner-trading-cards-farming/releases).

Or run it from source with [Node.js](https://nodejs.org) 22.12 or newer:

```sh
git clone https://github.com/GameExplorer/gleaner-trading-cards-farming.git
cd gleaner-trading-cards-farming
npm install
npm start
```

Press **Show QR code** and scan it with the Steam mobile app. Your password is
never entered into the program.

- **Play all** runs every game at the same time.
- **Play** next to a game runs only that game until its cards have dropped.
  Pressing it on another game switches to that one.

**Check for drops every** sets how often the app looks for dropped cards, from 5 to
60 minutes (10 by default). You can change it while games are running.

Closing the window stops farming; minimise it to keep going.

## How it works

1. Reads your badge pages to find games with drops left.
2. Runs the games you chose, and checks for drops every 10 minutes (adjustable in
   the app) or as soon as Steam reports a new item.
   - **Play all** runs them all at once. Steam allows 32 at a time, so with more
     than that they take turns.
   - **Play** on one game runs it alone. Cards tend to drop faster this way.
   - The terminal version runs games that have enough hours one after another. If
     none has, it runs up to 32 at once until one does.
3. Pauses while you play on this account elsewhere. If you start a game while it
   is running, Steam may warn that the account is in use; continue, and the
   farmer backs off until you finish.

### Opening the download

Your system may warn you when you try to open the file:

- **Windows:** choose *More info*, then *Run anyway*.
- **macOS:** try to open it once, then allow it under *System Settings > Privacy
  & Security*. Use the `arm64` file for Apple Silicon and `x64` for Intel.
- **Linux:** make the AppImage executable first (`chmod +x`).

### Build it yourself

`npm run dist` builds for the system you are on and puts the result in `dist/`.

### Terminal only


```sh
npm run cli -- --list    # check what is left to drop
npm run cli              # farm until nothing is left (Ctrl+C to stop)
```

| Option | Effect |
| --- | --- |
| `--list` | Show games with drops left, then exit |
| `--hours <n>` | Hours a game needs before it drops cards (default 3) |
| `--logout` | Delete the saved login |


## Your login

Signing in saves a token that gives access to your account. It is kept in your
user settings folder, never in the project folder:

| System | Folder |
| --- | --- |
| Linux | `~/.config/gleaner` |
| Windows | `%APPDATA%\gleaner` |
| macOS | `~/Library/Application Support/gleaner` |

- The app encrypts it (`token.enc`) with the system keyring. 
- The terminal version stores it unencrypted (`token`), readable only by your
  user.
- The app takes over a login saved by the terminal version, so the terminal
  version asks you to sign in again afterwards.

**Sign out** deletes the token. To revoke it from Steam's side, deauthorize
devices in your Steam Guard settings.



## Development

```sh
npm test
```

## License

[ISC](LICENSE). Not affiliated with or endorsed by Valve. Steam is a trademark of
Valve Corporation.
