using Zuil.Host.Kiosk;

namespace Zuil.Host.Workers;

/// <summary>
/// Restarts the kiosk screen when its page goes quiet.
///
/// systemd already restarts the browser when its process ends. This covers the
/// rest: a crashed tab, a page stuck on an error, a frozen renderer. The kiosk
/// page posts a heartbeat every few seconds; when the unit has been running for
/// a while and no heartbeat came for <see cref="Silence"/>, the unit is restarted.
/// </summary>
public sealed class KioskWatchdogWorker : BackgroundService
{
    /// <summary>How long without a heartbeat counts as hung.</summary>
    public static readonly TimeSpan Silence = TimeSpan.FromSeconds(60);

    /// <summary>Time a freshly started browser gets to load before it is judged.</summary>
    public static readonly TimeSpan StartupGrace = TimeSpan.FromSeconds(90);

    private static readonly TimeSpan CheckEvery = TimeSpan.FromSeconds(15);

    private readonly KioskControl _kiosk;
    private readonly ILogger<KioskWatchdogWorker> _logger;
    private DateTimeOffset _lastRestart = DateTimeOffset.MinValue;

    public KioskWatchdogWorker(KioskControl kiosk, ILogger<KioskWatchdogWorker> logger)
    {
        _kiosk = kiosk;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var started = DateTimeOffset.UtcNow;
        using var timer = new PeriodicTimer(CheckEvery);

        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                var state = await _kiosk.GetUnitStateAsync(stoppingToken);

                // Not installed (a laptop), stopped by an administrator, or
                // between restarts: nothing to watch.
                if (state is not { ActiveState: "active" })
                {
                    continue;
                }

                var now = DateTimeOffset.UtcNow;
                var since = Latest(state.Since ?? started, started, _lastRestart);
                if (now - since < StartupGrace)
                {
                    continue;
                }

                var heartbeat = _kiosk.LastHeartbeat;
                if (heartbeat is not null && now - heartbeat.Value < Silence)
                {
                    continue;
                }

                _logger.LogWarning(
                    "Kiosk page silent since {Heartbeat}; restarting {Unit}",
                    heartbeat?.ToString("O") ?? "start", KioskControl.Unit);
                _lastRestart = now;
                await _kiosk.RestartAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kiosk watchdog check failed");
            }
        }
    }

    private static DateTimeOffset Latest(params DateTimeOffset[] values) => values.Max();
}
