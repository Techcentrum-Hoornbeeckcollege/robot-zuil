using Zuil.Core.Abstractions;
using Zuil.Core.Devices;
using Zuil.Host.Device;

namespace Zuil.Host.Endpoints;

public static class DeviceEndpoints
{
    public static void MapDeviceEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/device");

        group.MapGet("/status", (IDeviceBridge device) =>
            Results.Ok(new { connected = device.IsConnected }));

        group.MapPost("/clear", async (IDeviceBridge device, CancellationToken ct) =>
        {
            // Checked rather than assumed: the catalogue decides what a visitor
            // may reach, so marking a command admin-only there closes this route
            // too, instead of leaving a second list to remember.
            if (!DeviceCatalogue.Clear.AllowedFromKiosk)
            {
                return Results.NotFound();
            }

            await device.SendAsync(DeviceCatalogue.Clear.Build(), ct);
            return Results.NoContent();
        });

        // The piston slider on the greeting screen. One fixed operation taking a
        // number the catalogue bounds to 0..100; the rate limiter in front of the
        // bus still applies, and the screen throttles while dragging.
        group.MapGet("/piston", (PistonState piston, IDeviceBridge device) =>
            Results.Ok(new PistonResponse(piston.Position, device.IsConnected, Ok: true)));

        group.MapPost("/piston", async (
            PistonRequest request,
            PistonState piston,
            IDeviceBridge device,
            CancellationToken ct) =>
        {
            if (!DeviceCatalogue.PistonPosition.AllowedFromKiosk)
            {
                return Results.NotFound();
            }

            var position = Math.Clamp(request.Position, 0, 100);
            piston.Position = position;

            var reply = await device.SetPistonAsync(position, ct);

            return Results.Ok(new PistonResponse(
                position, device.IsConnected, Ok: reply is { IsSuccess: true }));
        });

        // No endpoint here takes a command key, a command byte or a payload.
        // Everything this API can do is one fixed operation, because it is
        // reachable from a touchscreen in a public lobby — the catalogue-driven
        // surface, where any declared command can be sent, is behind the admin
        // session (see AdminEndpoints).
    }
}

public sealed record PistonRequest(int Position);

public sealed record PistonResponse(int Position, bool Connected, bool Ok);
