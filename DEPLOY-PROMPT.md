# Prompt for a local Claude Code session on the Raspberry Pi

Paste everything below the line into Claude Code running **on the Raspberry Pi
inside the pole** (or a laptop with the repo, for steps 1–4 only).

---

You are on the Raspberry Pi that runs the "robot-zuil" kiosk: a pole in the
Techcentrum Amersfoort (Hoornbeeck College) with a touchscreen, an ESP32 on
i2c, and a piston. Your job: **check the new version, run it, verify the i2c link
to the ESP32, and deploy it**. Report back clearly at the end. Ask me (multiple
choice, short) before anything destructive or anything not listed here.

## How to work with me

- Answer **short and direct**, focused on my goal. No long essays.
- If the goal isn't clear, **ask multiple-choice questions** instead of guessing.
- Build it exactly the way I ask, not the way you interpret it.

## Project context (everything decided so far)

**What it is.** A Raspberry Pi built into a big pole ("zuil") in the
**Techcentrum Amersfoort**, next to **Hoornbeeck College Amersfoort**. Visitors
use it to sign in to meetings and to find their way to the right room. The Pi
is the system that gets deployed; the touchscreen attached to it is the
production screen. Its resolution and orientation were never confirmed, so the
UI scales to any size, portrait or landscape. Everything is aimed at a
**Dutch audience**, so all UI text is in Dutch.

**What existed before (v0.4.1).** An ASP.NET Core 9 single-file binary with an
embedded React/Vite frontend, Outlook (Microsoft Graph) sync of six room
calendars into SQLite, settings edited from the touchscreen, an ESP32 on i2c
lighting room indicators, and systemd + Chromium `--kiosk` on the Pi. Layout:
`src/Zuil.*` (Core, Graph, Storage, Device, Host), `frontend/`,
`firmware/esp32/`, `schema/device-protocol.md`, `docs/`, `scripts/`, `deploy/`.
The request was to "rework everything" while the base system keeps working.

**My requirements and the answers I gave:**
- Mostly **easy navigation**: big buttons and an easy list of today's meetings.
  - The home screen shows: **today's meetings list + clock/welcome**. Name
    search and the old agenda screens ("Straks", "Alle agenda's", attract
    screen) were removed from the UI.
  - "Sign in to a meeting" means **just find it + get directions** (no check-in
    log, no notifying the organiser).
  - Meeting **titles stay hidden** on the public screen (the server hides them).
- A **settings button always in the corner**, protected by a login.
  - Login is a **PIN code** on a big numeric keypad (default `1234`).
- **Admin panel** with tabs in the neutral shadcn-style sidebar look (the
  `neutral-sidebar-style` skill), made for a kiosk, with an **on-screen
  keyboard** (Dutch QWERTY, plus a number pad for numeric fields).
  - Pages: Outlook & secrets (everything needed for the agenda API), Ruimtes,
    Synchronisatie, Apparaat/i2c, Weergave & Privacy, Account & Systeem,
    Diagnose.
  - Theme: **switchable light/dark/system** (admin only).
- **Piston** in the pole, controlled over i2c **via the ESP32**.
  - Position **0–100 %**, set by the user on screen with a slider, **live while
    dragging**.
  - First version: a big "Zuiger" fader at the bottom. Then I said the UI was
    **too bloated**: now it's a very clean, easy-to-read UI, and the slider is
    called **"Hoogte"**, smaller, docked on the **right side**, always on screen.
  - How the ESP32 drives the piston (servo, motor driver, feedback) is
    **unknown**. The ESP board has a connector labelled **"CYL1"** on its side.
    **The firmware will be done separately (Pi side only for now)**, so the
    command is documented in `schema/device-protocol.md` and is not
    implemented on the ESP.
- **i2c:** Pi pins **GPIO 2 (SDA) and GPIO 3 (SCL)**. "Test every way to connect
  until something works; if everything fails, tell me and I'll swap the
  **blue and yellow** wires." i2c is expected to already work on the ESP side.
- **Colours:** the visitor screens should use bright colours plus Hoornbeeck
  colours. The Hoornbeeck website was unreachable from the cloud session, so
  the current palette is a guess: a single calm blue accent `#1b4fa0` on white
  (CSS variables `--v-*` at the top of `frontend/src/styles.css`, plus unused
  `--hb-*` brand variables). **The real Hoornbeeck hex colours are still to
  do.** If you can reach hoornbeeck.nl, ask me whether to apply its colours.

**Open items:**
1. ESP32 firmware: handle `SET_POSITION 0x05` (0–100) → move the piston on CYL1.
2. Real Hoornbeeck colours.
3. Confirm the i2c link on the real hardware (`i2cdetect`/scan), and whether
   the wires need swapping.
4. Fill in Outlook credentials and rooms on the device, and change the PIN.
5. Release this branch (then the auto-updater can be re-enabled).
6. A pull request has not been made yet; ask me first.

## Context: what changed on this branch

Repository: `Techcentrum-Hoornbeeckcollege/robot-zuil`, branch
`claude/beautiful-knuth-oiwak6` (not merged, not released yet).

- **Visitor screen (Dutch):** a clean, light screen with a clock, "Welkom bij het
  Techcentrum", and today's meetings (meeting subjects hidden). Tapping a
  meeting shows the room, floor, time and walking route, and lights that room's
  indicator on the pole. A narrow vertical **Hoogte** slider (0–100 %) sits on
  the right edge of every visitor screen and moves the piston live.
- **Settings:** a gear in the top-right corner opens a **PIN keypad**. The
  default PIN is **1234** (4–8 digits). An install that still has the old default
  password `password` is switched to PIN 1234 automatically at its next start.
- **Admin panel:** a sidebar in the neutral style with a light/dark/system
  switch. Pages: Outlook & geheimen, Ruimtes, Synchronisatie, Apparaat & i2c,
  Weergave & privacy, Account & systeem, Diagnose. There is a Dutch QWERTY
  on-screen keyboard, with a number pad for numeric fields.
- **i2c auto-scan:** runs at every start if the ESP32 doesn't answer PING at the
  configured bus/address (default bus 1, address `0x42`), and when you press
  **Instellingen → Apparaat & i2c → Zoeken**. It tries every `/dev/i2c-N` and
  every address `0x08`–`0x77`, sends a framed PING to anything that answers,
  and then runs a slow software test on GPIO 2/3, first normal and then with
  SDA/SCL swapped. Whatever answers PING is used and saved. If only the swapped
  test answers, or nothing answers, it says: **swap the blue and yellow wires**.
- **New device command:** `SET_POSITION` = `0x05`, payload one byte `0..100`, for
  the piston. **The ESP32 firmware does NOT implement it yet** (it lives in
  `firmware/esp32/`, which was deliberately not changed). Until it does, the
  ESP answers NACK and the piston will not move. That is expected; do not "fix"
  it in the firmware unless I ask.
- New public API: `GET/POST /api/device/piston` (`{"position":0..100}`). New
  admin API: `POST /api/admin/device/scan` and `GET /api/admin/device/scan`.
  Login: `POST /api/admin/session` with `{"password":"<PIN>"}`.

## Hardware facts

| Signal | Pi | ESP32 |
|---|---|---|
| SDA | GPIO 2 (header pin 3) | GPIO 21 |
| SCL | GPIO 3 (header pin 5) | GPIO 22 |
| Attention (optional) | GPIO 17 (pin 11) | GPIO 4 |
| GND | pin 6 | GND (**must be shared**) |

- The ESP32 firmware is an i2c **slave at 0x42**, 100 kHz, and answers PING
  (`0x01`) with PONG (`0x81`).
- The piston hangs off the ESP32 connector marked **CYL1**.
- The user suspects the **blue and yellow wires (SDA/SCL) may be swapped**. If
  every test fails, tell the user to swap them and then re-test. Do not try to
  work around it in software.

## Steps

### 1. Get the code
```bash
cd ~/robot-zuil 2>/dev/null || git clone https://github.com/Techcentrum-Hoornbeeckcollege/robot-zuil.git ~/robot-zuil && cd ~/robot-zuil
git fetch origin claude/beautiful-knuth-oiwak6
git checkout claude/beautiful-knuth-oiwak6
git pull
```

### 2. Toolchain
You need the .NET 9 SDK and Node 22 (`dotnet --version`, `node -v`). If they're
missing, ask me before installing. Suggested: .NET via
`https://dot.net/v1/dotnet-install.sh --channel 9.0`, Node via nvm or NodeSource.

### 3. Tests and builds
```bash
dotnet test robot-zuil.sln
(cd frontend && npm ci && npm run build)
```
Everything must pass (204 tests at the time of writing). Report any failure with
its output; don't skip tests.

### 4. Check the UI with fake hardware (optional, also works on a laptop)
```bash
./build/dev.sh
```
Open http://localhost:5173 and check: the meeting list, a tap on a meeting
showing directions, the Hoogte slider, the gear → PIN 1234 → admin, the
keyboard appearing when you tap a field, and light/dark mode. Stop with Ctrl-C.
If the calendar stays empty with "Waiting for NTP synchronisation", check
`timedatectl` (it must say `System clock synchronized: yes`).

### 5. i2c on the real hardware (Pi only)
```bash
ls /dev/i2c-*                 # must exist; otherwise enable i2c (step 6 does it) and reboot
sudo apt-get install -y i2c-tools
i2cdetect -y 1                # expect "42" in the grid
```
- `42` visible → the wiring and the ESP are fine.
- Nothing visible → check that the ESP32 has power and shares GND with the Pi,
  then run the full scan in step 8. If that also finds nothing, tell me to
  **swap the blue and yellow wires**, wait for me to confirm, then run it again.
- Something else visible (e.g. `3c`) but not `42` → another device is on the bus,
  or the ESP firmware isn't running or uses another address. Report it.

### 6. Build and install for real
```bash
./build/build.sh linux-arm64
sudo ./scripts/installzuil.sh artifacts/linux-arm64
```
The installer installs ICU and curl, creates the `zuil` user, adds it to the
`i2c`/`gpio`/`video` groups, enables `dtparam=i2c_arm=on` (a reboot is needed
if it just added that), installs to `/opt/zuil`, and enables the systemd units.

**Important — disable the auto-updater right after installing.** It installs
the latest GitHub *release* (currently 0.4.1, the old UI) every day at 17:00
and would wipe out this branch build:
```bash
sudo systemctl disable --now zuil-update.timer zuil-update.path
```
Tell me you did this. It should be re-enabled only after this branch has been
released.

### 7. Start and verify
```bash
sudo systemctl restart zuil zuil-kiosk
systemctl status zuil zuil-kiosk --no-pager
journalctl -u zuil -n 80 --no-pager
curl -s localhost:5000/api/health
curl -s localhost:5000/api/device/piston
```
In the journal, look for `Device responded to ping` (good) or `i2c-scan:` lines
followed by `i2c scan verdict: ...`. Quote the verdict to me.

### 8. Run the full i2c scan through the API
```bash
curl -s -c /tmp/zuil.cookies -H 'content-type: application/json' \
  -d '{"password":"1234"}' localhost:5000/api/admin/session
curl -s -b /tmp/zuil.cookies -X POST localhost:5000/api/admin/device/scan | python3 -m json.tool
rm -f /tmp/zuil.cookies
```
Report `verdict`, `found`, `suggestSwap` and the `log` lines. If the PIN was
already changed, ask me for it; never guess. Five wrong attempts lock the login
for a few minutes.

### 9. Test the indicators and the piston command
```bash
curl -s -X POST -H 'content-type: application/json' -d '{"position":50}' localhost:5000/api/device/piston
```
`"connected":true` means the bus works. `"ok":false` is expected until the
firmware handles `0x05`. Indicators can be tested under Instellingen →
Apparaat & i2c.

### 10. On the touchscreen
Check that Chromium shows the kiosk full-screen. Then tap the gear, enter PIN
1234, and remind me to **change the PIN** (Account & systeem) and to fill in
**Outlook & geheimen** (tenant ID, client ID, client secret; see
`docs/outlook-setup.md`) and **Ruimtes** (mailboxes, routes).

## Report back to me
A short list: tests pass/fail · UI checked yes/no · `/dev/i2c-*` present ·
`i2cdetect` result · scan verdict (and whether to swap blue/yellow) · services
running · updater disabled · anything that needs me.

## Don't
- Don't push, merge or make a release without asking.
- Don't change the ESP32 firmware unless asked.
- Don't put secrets (Outlook client secret, PIN) in files, commits or logs.
  They are entered on the touchscreen.
