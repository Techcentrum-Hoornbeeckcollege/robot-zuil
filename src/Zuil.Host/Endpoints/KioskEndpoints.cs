using Zuil.Host.Admin;
using Zuil.Host.Kiosk;

namespace Zuil.Host.Endpoints;

/// <summary>
/// The kiosk screen's heartbeat (public, loopback only) and leaving kiosk mode
/// (behind the admin session).
/// </summary>
public static class KioskEndpoints
{
    public static void MapKioskEndpoints(this IEndpointRouteBuilder app)
    {
        // Posted by the page every few seconds. Only the browser on this machine
        // is believed; anything else gets the same answer and changes nothing.
        app.MapPost("/api/kiosk/heartbeat", (HttpContext context, KioskControl kiosk) =>
        {
            kiosk.RecordHeartbeat(context.Connection.RemoteIpAddress);
            return Results.NoContent();
        });

        var admin = app.MapGroup("/api/admin/kiosk").AddEndpointFilter<AdminSessionFilter>();

        admin.MapGet("", async (KioskControl kiosk, CancellationToken ct) =>
        {
            var state = await kiosk.GetUnitStateAsync(ct);
            return Results.Ok(new KioskStatusResponse(
                Installed: state is not null,
                Active: state?.ActiveState == "active",
                ActiveState: state?.ActiveState,
                LastHeartbeat: kiosk.LastHeartbeat));
        });

        admin.MapPost("/exit", async (KioskControl kiosk, CancellationToken ct) =>
        {
            var error = await kiosk.ExitAsync(ct);
            return error is null
                ? Results.Accepted()
                : Results.Problem(detail: error, statusCode: StatusCodes.Status500InternalServerError);
        });
    }
}

public sealed record KioskStatusResponse(
    bool Installed,
    bool Active,
    string? ActiveState,
    DateTimeOffset? LastHeartbeat);
