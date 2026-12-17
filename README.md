# robot-zuil

Een wayfinding-kiosk voor het Techcentrum Amersfoort, gebouwd rond een zuil in de hal.

Het beginscherm toont een grote klok, een welkom en de vergaderingen van vandaag uit zes Outlook-zaalagenda's. Een bezoeker tikt op zijn vergadering en ziet in welke zaal die is en hoe hij erheen loopt. Tegelijk laat een ESP32 de bijbehorende indicator op de zuil oplichten.

Aan de rechterrand van elk bezoekersscherm zit een smalle **Hoogte**-schuif. Daarmee beweegt de zuiger (piston) in de zuil, van 0 tot 100 %.

Alles op het scherm is in het Nederlands. Onderwerpen van vergaderingen zijn standaard verborgen en de server verbergt ze zelf, zie [docs/privacy.md](docs/privacy.md).

## Over dit project en Claude

Een deel van dit project is gemaakt met hulp van Claude (AI), waaronder stukken code, de tests en deze documentatie. Voor het functioneren van de zuil maakt dat niet veel uit. Deze README en de bestanden in `docs/` zijn wel bedoeld om bij latere deploys opnieuw te gebruiken, zodat uitrollen en bijwerken makkelijk blijft. Houd ze dus bij als er iets verandert.

## Hoe het werkt

```
 Chromium --kiosk  ──HTTP/WS──▶  zuil  (één zelfstandig bestand op de Raspberry Pi)
                                  │
                                  ├─ React-frontend, ingebouwd in het bestand
                                  ├─ SQLite: agenda-cache, instellingen, zalen
                                  ├─ Microsoft Graph ──▶ 6 zaalpostvakken (Outlook)
                                  └─ i2c (100 kHz) ──▶ ESP32 ──▶ indicators en zuiger
```

- **Eén bestand.** Frontend, backend en hardwaredriver zitten in één zelfstandig programma. Er zijn geen configuratiebestanden en geen omgevingsvariabelen.
- **Instellen op het scherm.** Outlook-gegevens, zalen, wegbeschrijvingen, synchronisatie, i2c, privacy, poort en pincode stel je in op het touchscreen zelf.
- **Status** staat in `/var/lib/zuil/`: de database en `secret.key`. De sleutel ontsleutelt het Outlook-geheim en de wachtwoordhash.
- **ESP32.** De Pi stuurt commando's over i2c (adres `0x42`). De ESP32 laat de indicator oplichten en bestuurt via twee relais de zuiger. De zuiger heeft geen positiesensor, dus de positie wordt geschat uit de looptijd. Het protocol staat in [schema/device-protocol.md](schema/device-protocol.md).
- **Kiosk.** Op de Pi draaien twee systemd-diensten: `zuil` (de server) en `zuil-kiosk` (Chromium in kioskmodus, via Weston).

### Techniek

| Onderdeel | Keuze |
|---|---|
| Backend | ASP.NET Core 9, minimal APIs, single-file self-contained publish |
| Frontend | Vite + React + TypeScript, als resource in het programma ingebouwd |
| Outlook | MSAL (app-only token) en Graph `/calendarView` |
| Opslag | SQLite (`Microsoft.Data.Sqlite`), WAL-modus |
| Hardware | `System.Device.Gpio`, i2c naar een ESP32 op 100 kHz |
| Firmware | ESP32 (Arduino-framework) met PlatformIO |
| Kiosk | systemd + Weston + Chromium `--kiosk` |

### Mappen

```
build/          build.sh (één bestand bouwen) en dev.sh (ontwikkelen op een laptop)
deploy/         systemd-units en kiosk-scripts voor de Pi
scripts/        installzuil.sh (installeren/bijwerken), updatezuil.sh, runzuil.sh
docs/           architectuur, Outlook, bekabeling, deployment, privacy, beheer
firmware/esp32/ PlatformIO-firmware (i2c-slave)
frontend/       React-app
schema/         het protocol tussen Pi en ESP32
src/Zuil.Core/      modellen en interfaces, zonder I/O
src/Zuil.Graph/     agenda via Microsoft Graph (en een nepversie)
src/Zuil.Storage/   opslag in SQLite
src/Zuil.Device/    i2c naar de ESP32 (en een nepversie)
src/Zuil.Host/      het programma zelf
tests/
```

## Wat je nodig hebt

**Hardware**
- Raspberry Pi met Ubuntu of Raspberry Pi OS (arm64) en internet
- Voeding Pi: een **18 W USB-C-lader (5 V)**
- Touchscreen met een eigen voeding van **19 V**
- Beeld: een **display-naar-HDMI-kabel** van het scherm naar de Pi
- Touch: een **USB-naar-USB-C-kabel** van het scherm naar de Pi (USB-C aan de kant van het scherm)
- ESP32 (`esp32dev`) met relaisbord en zuiger
- Vier draden tussen Pi en ESP32: SDA, SCL en GND, en eventueel de attention-lijn

**Accounts en toegang**
- Een Microsoft Entra-omgeving (beheerder) en een Exchange-beheerder voor de zes zaalpostvakken

**Voor ontwikkelen en bouwen** (niet voor alleen installeren)
- .NET 9 SDK
- Node.js met npm
- PlatformIO (`pio`) voor de ESP32-firmware

## Installatie, stap voor stap

### 1. ESP32 flashen

Doe dit op een laptop, met de ESP32 via USB.

```bash
cd firmware/esp32
pio run -t upload        # bouwen en flashen
pio device monitor       # seriële log, 115200 baud
```

Je ziet `zuil firmware ready at 0x42` als het gelukt is. Zie [docs/wiring.md](docs/wiring.md).

### 2. Bekabeling Pi en ESP32

Beide werken op 3,3 V, dus je hebt geen level shifter nodig. Een gedeelde massa is verplicht: een ontbrekende GND is de meest voorkomende reden dat i2c "soms werkt".

| Signaal | Pi (BCM / pin) | ESP32 | Opmerking |
|---|---|---|---|
| SDA | GPIO 2 / pin 3 | GPIO 21 | De Pi heeft pull-ups, voeg er geen toe |
| SCL | GPIO 3 / pin 5 | GPIO 22 | |
| GND | pin 6 | GND | **Verplicht** |

- Houd SDA en SCL kort, onder ongeveer 20 cm.
- Laat de bus op 100 kHz staan.
- Voed de ESP32 maar uit één bron.
- Op het huidige bord is GPIO 4 de groene lamp, dus de attention-lijn wordt niet gebruikt. Zet de attention-pin op `-1` onder **Instellingen → Apparaat & i2c**.

### 3. Outlook inrichten

Volg [docs/outlook-setup.md](docs/outlook-setup.md):

1. Registreer een app in Entra (`robot-zuil-kiosk`, single tenant).
2. Geef de applicatie-permissie `Calendars.Read` en verleen beheerderstoestemming.
3. **Beperk de app tot de zes postvakken** met een `ApplicationAccessPolicy`. Sla dit niet over, want anders kan het apparaat in de hal alle agenda's van de organisatie lezen.
4. Maak een client secret aan (of gebruik een certificaat).

### 4. Installeren op de Pi

```bash
mkdir -p /tmp/zuil-setup && cd /tmp/zuil-setup
curl -sL https://github.com/Techcentrum-Hoornbeeckcollege/robot-zuil/releases/latest/download/zuil-linux-arm64.zip -o zuil-linux-arm64.zip
unzip -o zuil-linux-arm64.zip
sudo ./scripts/installzuil.sh ./linux-arm64
```

De installer is herhaalbaar en doet dit:
- maakt de gebruiker `zuil` aan en geeft toegang tot `i2c`, `gpio` en `video`
- zet de i2c-bus aan in `/boot/firmware/config.txt`
- plaatst de build in `/opt/zuil/releases/<tijdstip>/` en verwijst `/opt/zuil/current` ernaartoe
- registreert de diensten `zuil` en `zuil-kiosk`
- plant een dagelijkse automatische update, rond 17:00

Herstart daarna de Pi (voor i2c) en start de diensten:

```bash
sudo systemctl start zuil zuil-kiosk
sudo journalctl -u zuil -f
```

Controleer of de ESP32 antwoordt op `0x42`:

```bash
sudo apt install -y i2c-tools
i2cdetect -y 1
```

Staat `0x42` er niet: controleer de GND, of de ESP32 draait en of SDA en SCL niet omgedraaid zijn. Op het scherm kun je ook **Instellingen → Apparaat & i2c → Zoeken** gebruiken. Dat scant de bus en meldt of je de SDA- en SCL-draden moet wisselen.

### 5. Instellen op het touchscreen

1. Tik rechtsboven op het tandwiel en toets pincode `1234` in.
2. **Verander de pincode meteen** onder *Account & systeem*.
3. Vul onder *Outlook* tenant-id, client-id en client secret in en kies *Opslaan en testen*.
4. Voeg de zes zalen met hun wegbeschrijvingen toe.
5. Controleer onder *Apparaat & i2c* de verbinding en stel zo nodig de looptijd van de zuiger in.

Zie [docs/admin.md](docs/admin.md) voor alle tabbladen.

### 6. Bijwerken

De zuil werkt zichzelf dagelijks bij. Hij controleert de laatste stabiele GitHub-release, verifieert de SHA-256, zet de nieuwe versie klaar, controleert `/api/health` en draait bij een fout terug naar de vorige versie. Direct starten kan zo:

```bash
sudo systemctl start zuil-update.service
```

## Ontwikkelen

Zonder Entra, Pi of ESP32. Het gebruikt een nepagenda en een nepapparaat:

```bash
./build/dev.sh
```

De backend draait op `:5000` en Vite met hot reload op `:5173`. Open <http://localhost:5173>.

### Bouwen

```bash
./build/build.sh linux-arm64     # Raspberry Pi
./build/build.sh linux-x64       # x86_64 Ubuntu
```

Dit levert `artifacts/<rid>/zuil` op: één bestand. Zie [docs/deploy.md](docs/deploy.md).

## Voordat je het echt gebruikt

1. **Verander de pincode.** Standaard is die `1234` en de instellingenknop is voor iedereen zichtbaar.
2. **Beperk de Outlook-app** tot de zes postvakken (stap 3 hierboven).
3. **Lees [docs/privacy.md](docs/privacy.md)** voordat je iets uitbreidt wat de zuil toont. Onderwerpen zijn standaard verborgen om AVG-redenen.
4. **Zorg voor NTP** op de Pi. Hij heeft geen RTC, en met een verkeerde klok stuurt de zuil mensen naar de verkeerde zaal.
5. **Maak een back-up van `/var/lib/zuil/`**, de database en `secret.key` samen. Los van elkaar herstellen ze niets.
6. **Wachtwoord kwijt?** Stop de dienst, verwijder `/var/lib/zuil/zuil-cache.db` en start opnieuw. De zuil begint dan weer met pincode `1234`, maar alle instellingen en het Outlook-geheim zijn dan weg.

## Nog open

Wat de ESP32 uiteindelijk fysiek aanstuurt is nog niet bepaald. `SHOW_DIRECTION` bevat nu één `signalId` en de firmware laat de onboard-LED knipperen. Een ledstrip, verlichte bordjes en een bewegende pijl vragen elk een andere inhoud. Zie het einde van [schema/device-protocol.md](schema/device-protocol.md).

## Meer documentatie

| Document | Inhoud |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Opbouw en ontwerpkeuzes |
| [docs/admin.md](docs/admin.md) | Beheer op het touchscreen |
| [docs/outlook-setup.md](docs/outlook-setup.md) | Entra-app en rechten |
| [docs/wiring.md](docs/wiring.md) | Bekabeling en i2c |
| [docs/deploy.md](docs/deploy.md) | Bouwen en uitrollen |
| [docs/privacy.md](docs/privacy.md) | Privacykeuzes |
| [schema/device-protocol.md](schema/device-protocol.md) | Protocol Pi ↔ ESP32 |
