# robot-zuil

A wayfinding kiosk for the Techcentrum Amersfoort. The greeting screen shows a
big clock, a welcome, and today's meetings across six Outlook room calendars in
big tappable rows. A visitor taps their meeting and sees which room it is in and
how to walk there, while an ESP32 lights the matching indicator on the column.
A narrow **Hoogte** slider on the right edge of every visitor screen moves the piston in the column (0–100 %).

Meeting subjects are hidden by default and the server is what hides them — see
[docs/privacy.md](docs/privacy.md). Everything is in Dutch.

Everything configurable is configured **from the touchscreen** — tap the gear in
the corner, enter the PIN, and set Outlook credentials and secrets, rooms and
walking directions, sync timing, the i2c connection (with an automatic scan
that also detects swapped SDA/SCL wires), privacy, the listening port and the
PIN itself, with an on-screen keyboard. See [docs/admin.md](docs/admin.md).

Ships as **one self-contained binary** — frontend, backend and hardware driver
in a single file, with **no configuration files at all**. It keeps its state in
one directory and is set up entirely from its own screen.

## Stack

| Piece | Choice |
|---|---|
| Backend | ASP.NET Core 9, minimal APIs, single-file self-contained publish |
| Frontend | Vite + React + TypeScript, embedded in the binary as resources |
| Outlook | MSAL for app-only tokens + Graph `/calendarView` over `HttpClient` |
| Cache | SQLite (`Microsoft.Data.Sqlite`), WAL mode |
| Settings | SQLite, edited from the GUI; the Graph secret and admin password hashed/encrypted |
| Hardware | `System.Device.Gpio` → i2c to an ESP32 at 100 kHz |
| Kiosk | systemd + Chromium `--kiosk` on the Pi |

## Layout

```
build/          build.sh (single binary) and dev.sh (laptop dev loop)
deploy/         systemd units for the Pi
scripts/        installzuil.sh (install or update) and runzuil.sh (manual run)
docs/           architecture, Outlook setup, wiring, deployment, privacy, admin runbook
firmware/esp32/ PlatformIO i2c-slave firmware
frontend/       React SPA: shell + features/{search,agenda,admin,settings}
schema/         the Pi ↔ ESP32 protocol contract, shared by C# and C++
src/Zuil.Core/      models + interfaces, zero I/O
src/Zuil.Graph/     ICalendarSource over Microsoft Graph (+ a fake)
src/Zuil.Storage/   IMeetingStore over SQLite
src/Zuil.Device/    IDeviceBridge over i2c (+ a fake)
src/Zuil.Host/      the executable
tests/
```

## Develop

No Entra tenant, no Pi and no ESP32 needed:

```bash
./build/dev.sh
```

Backend with fakes on `:5000`, Vite with HMR on `:5173`. Open
<http://localhost:5173>.

## How to Run & Install

On your Raspberry Pi target device:

### 1. Download and extract the latest release

```bash
mkdir -p /tmp/zuil-setup && cd /tmp/zuil-setup

# Download latest release asset
curl -sL https://github.com/Techcentrum-Hoornbeeckcollege/robot-zuil/releases/latest/download/zuil-linux-arm64.zip -o zuil-linux-arm64.zip

# Unzip package
unzip -o zuil-linux-arm64.zip
```

### 2. Run the installer / updater

Run the unified idempotent installer/updater as root, pointing to the extracted `linux-arm64` directory:

```bash
sudo ./scripts/installzuil.sh ./linux-arm64
```

This installer automatically:
- Creates the dedicated `zuil` system user and grants hardware group permissions (`i2c`, `gpio`, `video`).
- Enables the I²C bus in `/boot/firmware/config.txt`.
- Stages the build into an immutable release directory (`/opt/zuil/releases/<timestamp>/`) and atomically updates the active symlink (`/opt/zuil/current`).
- Registers and enables the systemd services (`zuil.service` and `zuil-kiosk.service`).
- Registers a daily automatic updater, scheduled around 17:00 local time.

There is nothing to configure first — no config file, no environment file. The
kiosk boots unconfigured, keeps its state in `/var/lib/zuil/`, and is set up
from its own screen.

To start or check the services manually:
```bash
sudo systemctl start zuil zuil-kiosk
sudo journalctl -u zuil -f
```

The updater checks the latest stable GitHub release, verifies its SHA-256
manifest, stages it as a new atomic release, checks `/api/health`, and rolls
back to the previous release if startup fails. Run it immediately with:

```bash
sudo systemctl start zuil-update.service
```

### 3. Set it up from the touchscreen

Tap the gear in the top-right corner, enter PIN `1234`, change the PIN
under **Account & systeem**, then fill in Outlook, the rooms and the rest. See
[docs/admin.md](docs/admin.md) and [docs/outlook-setup.md](docs/outlook-setup.md).

## Build the deliverable

```bash
./build/build.sh linux-arm64     # Raspberry Pi
./build/build.sh linux-x64       # x86_64 Ubuntu desktop
```

Produces `artifacts/<rid>/zuil` — one file, nothing beside it. See
[docs/deploy.md](docs/deploy.md).

## Before this runs for real

1. **Change the admin PIN.** It ships as `1234`, and the settings button is
   visible to anyone — so until you change them, anyone who
   has read this repository can reconfigure the kiosk from the lobby. Do it
   under Instellingen → Account & systeem on first login.
2. **[docs/outlook-setup.md](docs/outlook-setup.md)** — register the Entra app,
   and *scope it to the six mailboxes with an `ApplicationAccessPolicy`*.
   Without that step, the credential on a device in a public lobby can read every
   calendar in the tenant. This matters more now that the credential is typed in
   on a touchscreen rather than placed on the device by whoever set it up.
3. **[docs/privacy.md](docs/privacy.md)** — read before widening anything the
   kiosk shows. Several decisions (exact-match only, no autocomplete, subjects
   hidden by default and nulled server-side) are there for GDPR reasons and are
   expensive to retrofit. Turning subjects on for *Iedereen* is a decision for
   whoever owns the building's privacy statement.
4. **[docs/wiring.md](docs/wiring.md)** — share a ground, keep i2c short, leave
   the bus at 100 kHz.
5. Make sure NTP works on the Pi. It has no RTC, and a wayfinding kiosk with a
   wrong clock confidently sends people to the wrong room.
6. **Back up `/var/lib/zuil/` — the database and `secret.key` together.** The
   database holds every setting, the admin password hash and the encrypted
   Outlook credential; the key file is what decrypts it. Either one alone
   recovers nothing.

## Known open decision

What the ESP32 physically drives is not settled, so `SHOW_DIRECTION` currently
carries a single `signalId` and the firmware blinks the onboard LED. An LED
strip, a bank of lit signs and a moving arrow each want a different payload —
see the end of [schema/device-protocol.md](schema/device-protocol.md).
