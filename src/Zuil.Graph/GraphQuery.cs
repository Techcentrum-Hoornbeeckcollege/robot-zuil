using System.Globalization;

namespace Zuil.Graph;

/// <summary>Query-string pieces for Graph requests.</summary>
internal static class GraphQuery
{
    /// <summary>
    /// The calendarView window as <c>startDateTime=…&amp;endDateTime=…</c>.
    /// </summary>
    /// <remarks>
    /// The times used to go in raw with the round-trip format, so a local offset
    /// like <c>+01:00</c> put a literal '+' in the query, which a server decodes
    /// as a space. Graph then refused every request with ErrorInvalidParameter
    /// ("The value '…T12:32:33 01:00' of parameter 'StartDateTime' is invalid").
    /// UTC with a 'Z' and escaping make that impossible.
    /// </remarks>
    public static string CalendarWindow(DateTimeOffset from, DateTimeOffset to) =>
        $"startDateTime={Format(from)}&endDateTime={Format(to)}";

    private static string Format(DateTimeOffset value) =>
        Uri.EscapeDataString(
            value.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture));
}
