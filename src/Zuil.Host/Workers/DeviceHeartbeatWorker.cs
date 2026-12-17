using Zuil.Core.Abstractions;

namespace Zuil.Host.Workers;

/// <summary>
/// Pings the ESP32 every few seconds, so <see cref="IDeviceBridge.IsConnected"/>
/// reflects the link now and not only after the next slider move. The visitor
/// screen locks the height slider on that flag.
/// </summary>
public sealed class DeviceHeartbeatWorker : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(3);

    private readonly IDeviceBridge _device;
    private readonly ILogger<DeviceHeartbeatWorker> _logger;

    public DeviceHeartbeatWorker(IDeviceBridge device, ILogger<DeviceHeartbeatWorker> logger)
    {
        _device = device;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        bool? last = null;

        do
        {
            try
            {
                await _device.PingAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Device ping failed");
            }

            var now = _device.IsConnected;
            if (now != last)
            {
                if (now)
                {
                    _logger.LogInformation("Device connected");
                }
                else
                {
                    _logger.LogWarning("Device not answering; height slider locked");
                }

                last = now;
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
