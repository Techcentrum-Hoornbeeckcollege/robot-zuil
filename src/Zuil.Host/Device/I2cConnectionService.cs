using Zuil.Core.Abstractions;
using Zuil.Device;

namespace Zuil.Host.Device;

/// <summary>
/// Finds the column on the i2c bus and keeps the bridge pointed at it.
///
/// Runs once at startup when the configured bus/address does not answer PING,
/// and again whenever an administrator presses "Zoeken" under Apparaat. When
/// the column turns up somewhere else, the bridge is re-pointed and the new bus
/// and address are saved, so the next boot goes straight there.
/// </summary>
public sealed class I2cConnectionService
{
    private readonly IDeviceBridge _bridge;
    private readonly I2cScanner _scanner;
    private readonly ISettingsStore _store;
    private readonly ISettingsProvider _settings;
    private readonly ILogger<I2cConnectionService> _logger;
    private readonly SemaphoreSlim _scanning = new(1, 1);

    public I2cConnectionService(
        IDeviceBridge bridge,
        I2cScanner scanner,
        ISettingsStore store,
        ISettingsProvider settings,
        ILogger<I2cConnectionService> logger)
    {
        _bridge = bridge;
        _scanner = scanner;
        _store = store;
        _settings = settings;
        _logger = logger;
    }

    public I2cScanReport? LastReport { get; private set; }

    public bool IsRealBus => _bridge is II2cConnection;

    /// <summary>Ping first; scan only when the column is not where we expect it.</summary>
    public async Task EnsureConnectedAsync(CancellationToken ct)
    {
        if (await _bridge.PingAsync(ct))
        {
            _logger.LogInformation("Device responded to ping");
            return;
        }

        _logger.LogWarning("Device did not respond to ping; scanning every i2c option");
        await ScanAsync(allowSoftwareProbe: true, ct);
    }

    public async Task<I2cScanReport> ScanAsync(bool allowSoftwareProbe, CancellationToken ct)
    {
        await _scanning.WaitAsync(ct);
        try
        {
            var delay = _settings.Current.Device.ResponseDelay;

            I2cScanReport report;
            if (_bridge is II2cConnection connection)
            {
                // Hold the bridge's bus lock so a visitor dragging the slider does
                // not interleave bytes with the scan.
                report = await connection.ExclusiveAsync(
                    () => _scanner.ScanAsync(delay, allowSoftwareProbe, ct), ct);

                if (report.Found is { } found
                    && (found.BusId != connection.BusId || found.Address != connection.Address))
                {
                    connection.Reconnect(found.BusId, found.Address);
                    await SaveTargetAsync(found, ct);
                }

                if (report.Found is not null)
                {
                    await _bridge.PingAsync(ct);
                }
            }
            else
            {
                report = await _scanner.ScanAsync(delay, allowSoftwareProbe: false, ct);
                report = report with
                {
                    Verdict = "Testmodus: er draait een nep-apparaat. " + report.Verdict,
                };
            }

            LastReport = report;
            _logger.LogInformation("i2c scan verdict: {Verdict}", report.Verdict);
            return report;
        }
        finally
        {
            _scanning.Release();
        }
    }

    private async Task SaveTargetAsync(I2cTarget target, CancellationToken ct)
    {
        var current = await _store.LoadAsync(ct);
        await _store.SaveAsync(
            current with
            {
                Device = current.Device with { BusId = target.BusId, Address = target.Address },
            },
            ct);
        await _settings.ReloadAsync(ct);

        _logger.LogInformation(
            "Saved i2c target bus {Bus}, address 0x{Address:X2}", target.BusId, target.Address);
    }
}

/// <summary>Last position sent to the piston, so a new screen starts where the slider was.</summary>
public sealed class PistonState
{
    private int _position;

    public int Position
    {
        get => Volatile.Read(ref _position);
        set => Volatile.Write(ref _position, Math.Clamp(value, 0, 100));
    }
}
