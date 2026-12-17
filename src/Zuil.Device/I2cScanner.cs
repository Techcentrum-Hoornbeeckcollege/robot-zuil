using Microsoft.Extensions.Logging;
using System.Device.Gpio;
using System.Device.I2c;
using System.Diagnostics;
using Zuil.Core.Abstractions;
using Zuil.Core.Devices;

namespace Zuil.Device;

/// <summary>
/// Tries every way the Pi can reach the column over i2c, until something answers.
///
///  1. Every hardware bus (/dev/i2c-N), every 7-bit address 0x08..0x77.
///  2. On every address that answers: a framed PING, to tell the ESP32 apart
///     from anything else on the bus.
///  3. If nothing answers at all: a slow software (bit-banged) probe on GPIO 2
///     and 3 — first the normal way round (SDA=2, SCL=3), then swapped. If only
///     the swapped probe finds something, the blue and yellow wires are swapped.
///     The pins are handed back to the hardware i2c block afterwards.
///
/// Everything is logged, so the admin screen can show exactly what was tried.
/// </summary>
public sealed class I2cScanner
{
    /// <summary>Header pins 3 and 5 on every 40-pin Pi.</summary>
    public const int SdaPin = 2;
    public const int SclPin = 3;

    private const int FirstAddress = 0x08;
    private const int LastAddress = 0x77;

    private readonly ILogger<I2cScanner> _logger;

    public I2cScanner(ILogger<I2cScanner> logger) => _logger = logger;

    public static IReadOnlyList<int> AvailableBuses() =>
        Directory.Exists("/dev")
            ? [.. Directory.GetFiles("/dev", "i2c-*")
                .Select(path => int.TryParse(Path.GetFileName(path)[4..], out var id) ? id : -1)
                .Where(id => id >= 0)
                .Order()]
            : [];

    public async Task<I2cScanReport> ScanAsync(
        TimeSpan responseDelay, bool allowSoftwareProbe, CancellationToken ct)
    {
        var log = new List<string>();
        void Note(string line)
        {
            log.Add(line);
            _logger.LogInformation("i2c-scan: {Line}", line);
        }

        var buses = AvailableBuses();
        var reports = new List<I2cBusReport>();
        I2cTarget? found = null;

        if (buses.Count == 0)
        {
            Note("Geen enkele i2c-bus gevonden (/dev/i2c-*). i2c staat uit op deze Pi.");
        }

        foreach (var bus in buses)
        {
            ct.ThrowIfCancellationRequested();
            Note($"Bus {bus}: adressen 0x{FirstAddress:X2}–0x{LastAddress:X2} afzoeken…");

            var addresses = new List<int>();
            var pings = new List<int>();
            string? error = null;

            try
            {
                for (var address = FirstAddress; address <= LastAddress; address++)
                {
                    if (Answers(bus, address))
                    {
                        addresses.Add(address);
                    }
                }

                Note(addresses.Count == 0
                    ? $"Bus {bus}: niemand antwoordt."
                    : $"Bus {bus}: antwoord op {string.Join(", ", addresses.Select(Hex))}.");

                foreach (var address in addresses)
                {
                    if (await PingAsync(bus, address, responseDelay, ct))
                    {
                        pings.Add(address);
                        Note($"Bus {bus}, {Hex(address)}: PONG — dit is de zuil.");
                        found ??= new I2cTarget(bus, address);
                    }
                    else
                    {
                        Note($"Bus {bus}, {Hex(address)}: antwoordt, maar niet op PING.");
                    }
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException
                                       or PlatformNotSupportedException or ArgumentException)
            {
                error = ex.Message;
                Note($"Bus {bus}: kon niet openen ({ex.Message}).");
            }

            reports.Add(new I2cBusReport(bus, addresses, pings, error));
        }

        var anyAddress = reports.Any(report => report.Addresses.Count > 0);

        var software = new I2cSoftwareProbe(false, [], [], null, null);
        if (found is null && !anyAddress && allowSoftwareProbe)
        {
            software = SoftwareProbe(Note);
        }

        var (verdict, swap) = Verdict(buses.Count, reports, software, found);
        Note(verdict);

        return new I2cScanReport
        {
            Buses = reports,
            Software = software,
            Found = found,
            SuggestSwap = swap,
            Verdict = verdict,
            Log = log,
        };
    }

    /// <summary>A one-byte read, like i2cdetect -r: harmless to an ESP32 slave.</summary>
    private static bool Answers(int bus, int address)
    {
        using var device = I2cDevice.Create(new I2cConnectionSettings(bus, address));

        try
        {
            device.ReadByte();
            return true;
        }
        catch (IOException)
        {
            return false;
        }
    }

    private static async Task<bool> PingAsync(
        int bus, int address, TimeSpan responseDelay, CancellationToken ct)
    {
        using var device = I2cDevice.Create(new I2cConnectionSettings(bus, address));
        var frame = Framing.Encode(DeviceCommand.Ping, ReadOnlySpan<byte>.Empty);

        for (var attempt = 0; attempt < 3; attempt++)
        {
            try
            {
                device.Write(frame);
                await Task.Delay(responseDelay, ct);

                var buffer = new byte[Framing.MaxFrame];
                device.Read(buffer);

                if (Framing.TryDecode(buffer, out var code, out _)
                    && code == (byte)DeviceResponse.Pong)
                {
                    return true;
                }
            }
            catch (IOException)
            {
                // Retry: an ESP32 slave NACKs now and then.
            }

            await Task.Delay(20, ct);
        }

        return false;
    }

    private I2cSoftwareProbe SoftwareProbe(Action<string> note)
    {
        note("Software-test op GPIO 2 en 3 (langzaam, normaal en verwisseld)…");

        GpioController? gpio = null;
        try
        {
            gpio = new GpioController();
            gpio.OpenPin(SdaPin, PinMode.Input);
            gpio.OpenPin(SclPin, PinMode.Input);

            var levels = $"GPIO {SdaPin}={(int)gpio.Read(SdaPin)}, GPIO {SclPin}={(int)gpio.Read(SclPin)}";
            note($"Rustniveau van de lijnen: {levels} (beide 1 is goed).");

            var normal = new SoftI2c(gpio, sda: SdaPin, scl: SclPin).Scan(FirstAddress, LastAddress);
            note(normal.Count == 0
                ? "Normaal (blauw/geel zoals bedoeld): niemand antwoordt."
                : $"Normaal: antwoord op {string.Join(", ", normal.Select(Hex))}.");

            var swapped = new SoftI2c(gpio, sda: SclPin, scl: SdaPin).Scan(FirstAddress, LastAddress);
            note(swapped.Count == 0
                ? "Verwisseld (SDA en SCL omgedraaid): niemand antwoordt."
                : $"Verwisseld: antwoord op {string.Join(", ", swapped.Select(Hex))}.");

            return new I2cSoftwareProbe(true, normal, swapped, levels, null);
        }
        catch (Exception ex)
        {
            note($"Software-test niet mogelijk: {ex.Message}");
            return new I2cSoftwareProbe(true, [], [], null, ex.Message);
        }
        finally
        {
            gpio?.Dispose();
            RestoreHardwareI2c(note);
        }
    }

    /// <summary>
    /// Opening the pins as GPIO takes them away from the i2c block. Hand them
    /// back (ALT0), or the hardware bus stays dead until a reboot.
    /// </summary>
    private static void RestoreHardwareI2c(Action<string> note)
    {
        foreach (var (file, args) in new[]
                 {
                     ("pinctrl", $"set {SdaPin},{SclPin} a0 pu"),
                     ("raspi-gpio", $"set {SdaPin}-{SclPin} a0 pu"),
                 })
        {
            try
            {
                using var process = Process.Start(new ProcessStartInfo(file, args)
                {
                    RedirectStandardError = true,
                    RedirectStandardOutput = true,
                    UseShellExecute = false,
                });

                if (process is not null && process.WaitForExit(3000) && process.ExitCode == 0)
                {
                    note($"Pinnen teruggezet naar hardware-i2c ({file}).");
                    return;
                }
            }
            catch (Exception)
            {
                // Try the next tool.
            }
        }

        note("Let op: pinnen niet automatisch teruggezet. Herstart de Pi voor hardware-i2c.");
    }

    public static (string Verdict, bool SuggestSwap) Verdict(
        int busCount,
        IReadOnlyList<I2cBusReport> buses,
        I2cSoftwareProbe software,
        I2cTarget? found)
    {
        if (found is not null)
        {
            return ($"Gelukt: de zuil antwoordt op bus {found.BusId}, adres {Hex(found.Address)}.", false);
        }

        if (software.SwappedAddresses.Count > 0 && software.NormalAddresses.Count == 0)
        {
            return ("De blauwe en gele draad zitten verwisseld (SDA/SCL). "
                + "Wissel ze om en druk opnieuw op Zoeken.", true);
        }

        if (software.NormalAddresses.Count > 0)
        {
            return ("De bedrading klopt (software-test vindt "
                + string.Join(", ", software.NormalAddresses.Select(Hex))
                + "), maar de hardware-bus niet. Zet i2c aan (dtparam=i2c_arm=on) en herstart.",
                false);
        }

        if (buses.Any(bus => bus.Addresses.Count > 0))
        {
            var seen = buses.SelectMany(bus => bus.Addresses.Select(a => $"bus {bus.BusId} {Hex(a)}"));
            return ("Er antwoordt iets (" + string.Join(", ", seen) + "), maar niet met het "
                + "zuil-protocol. Controleer of de ESP32-firmware draait en het adres klopt.", false);
        }

        if (busCount == 0)
        {
            return ("i2c staat uit op deze Pi. Voer 'sudo raspi-config nonint do_i2c 0' uit "
                + "en herstart (installzuil.sh doet dit ook).", false);
        }

        return ("Alles geprobeerd, niets gevonden. Wissel de blauwe en gele draad (SDA/SCL) "
            + "en druk opnieuw op Zoeken. Controleer ook GND en de voeding van de ESP32.", true);
    }

    private static string Hex(int address) => $"0x{address:X2}";

    /// <summary>
    /// Bit-banged i2c, open-drain style: a line is "high" by letting go of it
    /// (input, the Pi's own pull-ups on GPIO 2/3 pull it up) and "low" by driving
    /// it. Only used to probe addresses, so it never sends a data byte.
    /// </summary>
    private sealed class SoftI2c(GpioController gpio, int sda, int scl)
    {
        private static readonly long HalfPeriod = Stopwatch.Frequency / 20_000; // ~10 kHz

        public List<int> Scan(int first, int last)
        {
            var found = new List<int>();
            Recover();

            for (var address = first; address <= last; address++)
            {
                Start();
                var ack = WriteByte((byte)(address << 1));
                Stop();

                if (ack)
                {
                    found.Add(address);
                }
            }

            return found;
        }

        private void Release(int pin) => gpio.SetPinMode(pin, PinMode.Input);

        private void Low(int pin)
        {
            gpio.SetPinMode(pin, PinMode.Output);
            gpio.Write(pin, PinValue.Low);
        }

        private static void Wait()
        {
            var until = Stopwatch.GetTimestamp() + HalfPeriod;
            while (Stopwatch.GetTimestamp() < until)
            {
                Thread.SpinWait(10);
            }
        }

        private void ClockHigh()
        {
            Release(scl);

            // Respect clock stretching, but never wait forever on a stuck line.
            var deadline = Stopwatch.GetTimestamp() + Stopwatch.Frequency / 500;
            while (gpio.Read(scl) == PinValue.Low && Stopwatch.GetTimestamp() < deadline)
            {
                Thread.SpinWait(10);
            }

            Wait();
        }

        /// <summary>Nine clocks with SDA released frees a slave stuck mid-byte.</summary>
        private void Recover()
        {
            Release(sda);
            for (var i = 0; i < 9; i++)
            {
                Low(scl);
                Wait();
                ClockHigh();
            }

            Stop();
        }

        private void Start()
        {
            Release(sda);
            ClockHigh();
            Low(sda);
            Wait();
            Low(scl);
            Wait();
        }

        private void Stop()
        {
            Low(sda);
            Wait();
            ClockHigh();
            Release(sda);
            Wait();
        }

        private bool WriteByte(byte value)
        {
            for (var bit = 7; bit >= 0; bit--)
            {
                if ((value & (1 << bit)) != 0)
                {
                    Release(sda);
                }
                else
                {
                    Low(sda);
                }

                Wait();
                ClockHigh();
                Low(scl);
            }

            Release(sda);
            Wait();
            ClockHigh();
            var ack = gpio.Read(sda) == PinValue.Low;
            Low(scl);
            Wait();

            return ack;
        }
    }
}
