using Zuil.Core.Abstractions;
using Zuil.Core.Admin;

namespace Zuil.Host.Settings;

/// <summary>
/// Makes sure there is an admin account to log in with.
///
/// Seeded rather than shipped in a file, because there are no files: a fresh
/// kiosk has to be reachable by someone standing in front of it with no SSH
/// access and nothing to edit.
/// </summary>
public static class AdminBootstrap
{
    public static async Task EnsureCredentialAsync(
        ISettingsStore store, ILogger logger, CancellationToken ct)
    {
        if (await store.GetAdminCredentialAsync(ct) is { } existing)
        {
            if (existing.IsDefault)
            {
                // Installs from before the PIN login still carry the old default
                // password, which cannot be typed on a numeric keypad. Still the
                // default either way, so re-seed it as the default PIN.
                if (!PasswordHasher.Verify(AdminCredential.DefaultPassword, existing.PasswordHash))
                {
                    await store.SetAdminCredentialAsync(
                        existing with { PasswordHash = PasswordHasher.Hash(AdminCredential.DefaultPassword) },
                        ct);
                    logger.LogInformation("Reset the default admin password to the default PIN");
                }

                WarnAboutDefault(logger, existing.Username);
            }

            return;
        }

        await store.SetAdminCredentialAsync(
            new AdminCredential(
                Username: AdminCredential.DefaultUsername,
                PasswordHash: PasswordHasher.Hash(AdminCredential.DefaultPassword),
                IsDefault: true),
            ct);

        logger.LogInformation(
            "Created the admin account {Username} with the default password",
            AdminCredential.DefaultUsername);

        WarnAboutDefault(logger, AdminCredential.DefaultUsername);
    }

    /// <summary>
    /// Said on every start until it is changed, because the panel's own banner
    /// is only seen by someone who already got in.
    /// </summary>
    private static void WarnAboutDefault(ILogger logger, string username) =>
        logger.LogWarning(
            "The admin account ({Username}) still has the default PIN (1234). Anyone who knows "
            + "this project can open Instellingen from the kiosk itself. Change it under "
            + "Instellingen → Account.",
            username);
}
