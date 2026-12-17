namespace Zuil.Core.Abstractions;

/// <summary>
/// The part of a real i2c bridge that can be pointed at another bus or address
/// while the kiosk runs, so the connection scan can adopt what it finds without
/// a restart. The fake bridge does not implement it.
/// </summary>
public interface II2cConnection
{
    int BusId { get; }

    int Address { get; }

    /// <summary>Re-opens the device on another bus/address.</summary>
    void Reconnect(int busId, int address);

    /// <summary>
    /// Runs <paramref name="work"/> while nothing else may use the bus, so a scan
    /// does not interleave bytes with a command from the kiosk.
    /// </summary>
    Task<T> ExclusiveAsync<T>(Func<Task<T>> work, CancellationToken ct);
}

/// <summary>What one full connection scan found, in a form the admin screen can show.</summary>
public sealed record I2cScanReport
{
    /// <summary>Every /dev/i2c-N, and who answered on it.</summary>
    public required IReadOnlyList<I2cBusReport> Buses { get; init; }

    /// <summary>The software test on GPIO 2/3, normal and with the wires swapped.</summary>
    public required I2cSoftwareProbe Software { get; init; }

    /// <summary>Bus/address where the column answered PING, if anywhere.</summary>
    public I2cTarget? Found { get; init; }

    /// <summary>True when the scan points at the blue and yellow wires.</summary>
    public bool SuggestSwap { get; init; }

    /// <summary>One plain Dutch sentence: what to do now.</summary>
    public required string Verdict { get; init; }

    /// <summary>Every step taken, in order, for the screen and the journal.</summary>
    public required IReadOnlyList<string> Log { get; init; }
}

public sealed record I2cTarget(int BusId, int Address);

public sealed record I2cBusReport(
    int BusId,
    IReadOnlyList<int> Addresses,
    IReadOnlyList<int> PingAddresses,
    string? Error);

public sealed record I2cSoftwareProbe(
    bool Attempted,
    IReadOnlyList<int> NormalAddresses,
    IReadOnlyList<int> SwappedAddresses,
    string? LineLevels,
    string? Error);
