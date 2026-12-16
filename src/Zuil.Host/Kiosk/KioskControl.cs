using System.Diagnostics;
using System.Globalization;
using System.Net;

namespace Zuil.Host.Kiosk;

/// <summary>
/// The kiosk screen (deploy/zuil-kiosk.service: Weston kiosk shell + Firefox as user zuil)
/// seen from the backend: the page's heartbeats, and stopping or restarting the
/// unit through systemctl.
///
/// The backend may manage exactly this one unit, and only because the polkit
/// rule in deploy/50-zuil-kiosk.rules says so. Leaving the kiosk is therefore
/// only possible from the admin panel, behind the PIN: the browser itself has
/// no way out, and a crash just brings the kiosk back.
/// </summary>
public sealed class KioskControl
{
    public const string Unit = "zuil-kiosk.service";

    /// <summary>
    /// Marks a stop as asked for by an administrator. The unit's ExecStopPost
    /// only switches to the desktop when this file exists; any other end of the
    /// browser (crash, Ctrl+Q) keeps the screen on the kiosk's own console
    /// until systemd has restarted it.
    /// </summary>
    public const string ExitFlagName = "kiosk-exit-requested";

    private readonly string _exitFlag;
    private readonly ILogger<KioskControl> _logger;
    private long _lastHeartbeatTicks;

    public KioskControl(string dataDirectory, ILogger<KioskControl> logger)
    {
        _exitFlag = Path.Combine(dataDirectory, ExitFlagName);
        _logger = logger;
    }

    /// <summary>When the kiosk page last said it was alive, or null if never.</summary>
    public DateTimeOffset? LastHeartbeat
    {
        get
        {
            var ticks = Interlocked.Read(ref _lastHeartbeatTicks);
            return ticks == 0 ? null : new DateTimeOffset(ticks, TimeSpan.Zero);
        }
    }

    /// <summary>
    /// Only the browser on this machine counts: a heartbeat from a laptop on the
    /// LAN says nothing about whether the screen in the lobby is alive.
    /// </summary>
    public bool RecordHeartbeat(IPAddress? remote)
    {
        if (remote is null || !IPAddress.IsLoopback(remote))
        {
            return false;
        }

        Interlocked.Exchange(ref _lastHeartbeatTicks, DateTimeOffset.UtcNow.UtcTicks);
        return true;
    }

    /// <summary>The unit's ActiveState and since when, or null without systemd.</summary>
    public async Task<KioskUnitState?> GetUnitStateAsync(CancellationToken ct)
    {
        var result = await RunSystemctlAsync(
            ct, "show", Unit, "--property=ActiveState,ActiveEnterTimestamp,LoadState", "--timestamp=unix");
        if (result is null || result.ExitCode != 0)
        {
            return null;
        }

        string? active = null, load = null;
        DateTimeOffset? since = null;
        foreach (var line in result.Output.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = line.Split('=', 2);
            var value = parts.Length == 2 ? parts[1].Trim() : "";
            switch (parts[0])
            {
                case "ActiveState": active = value; break;
                case "LoadState": load = value; break;
                case "ActiveEnterTimestamp" when value.StartsWith('@')
                    && long.TryParse(value.AsSpan(1), NumberStyles.Integer, CultureInfo.InvariantCulture, out var unix):
                    since = DateTimeOffset.FromUnixTimeSeconds(unix);
                    break;
            }
        }

        if (load is not "loaded" || active is null)
        {
            return null;
        }

        return new KioskUnitState(active, since);
    }

    /// <summary>
    /// Leaves kiosk mode: marks the stop as wanted, then stops the unit, whose
    /// ExecStopPost restarts the desktop. Returns an error text in
    /// Dutch, or null when it worked.
    /// </summary>
    public async Task<string?> ExitAsync(CancellationToken ct)
    {
        try
        {
            await File.WriteAllTextAsync(_exitFlag, DateTimeOffset.UtcNow.ToString("O"), ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Could not write {Flag}", _exitFlag);
            return "Kon de afsluitmarkering niet opslaan. Kijk onder Diagnose.";
        }

        var result = await RunSystemctlAsync(ct, "stop", "--no-block", Unit);
        if (result is { ExitCode: 0 })
        {
            _logger.LogWarning("Kiosk mode left from the admin panel");
            return null;
        }

        TryDelete(_exitFlag);
        _logger.LogError("systemctl stop {Unit} failed: {Output}", Unit, result?.Output ?? "not run");
        return result is null
            ? "systemctl is niet beschikbaar op dit systeem."
            : $"De kiosk kon niet worden gestopt ({result.Output.Trim()}). Is deploy/50-zuil-kiosk.rules geïnstalleerd?";
    }

    /// <summary>Restarts the kiosk screen, e.g. when its page stopped answering.</summary>
    public async Task<bool> RestartAsync(CancellationToken ct)
    {
        var result = await RunSystemctlAsync(ct, "restart", "--no-block", Unit);
        if (result is { ExitCode: 0 })
        {
            // A restart is a fresh chance: do not count the old silence against it.
            Interlocked.Exchange(ref _lastHeartbeatTicks, 0);
            return true;
        }

        _logger.LogError("systemctl restart {Unit} failed: {Output}", Unit, result?.Output ?? "not run");
        return false;
    }

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch
        {
            // Nothing to undo then.
        }
    }

    private async Task<ProcessResult?> RunSystemctlAsync(CancellationToken ct, params string[] args)
    {
        try
        {
            var info = new ProcessStartInfo("systemctl")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
            };
            info.ArgumentList.Add("--no-ask-password");
            foreach (var arg in args)
            {
                info.ArgumentList.Add(arg);
            }

            using var process = Process.Start(info);
            if (process is null)
            {
                return null;
            }

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(10));

            var output = process.StandardOutput.ReadToEndAsync(timeout.Token);
            var error = process.StandardError.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);

            return new ProcessResult(process.ExitCode, (await output) + (await error));
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            _logger.LogWarning("systemctl {Args} timed out", string.Join(' ', args));
            return null;
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return null; // no systemctl: a laptop or a container
        }
    }

    private sealed record ProcessResult(int ExitCode, string Output);
}

public sealed record KioskUnitState(string ActiveState, DateTimeOffset? Since);
