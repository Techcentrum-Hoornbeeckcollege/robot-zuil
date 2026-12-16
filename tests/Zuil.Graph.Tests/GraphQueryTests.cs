namespace Zuil.Graph.Tests;

public class GraphQueryTests
{
    /// <summary>
    /// A raw '+' in the query reads as a space on the server, and Graph refused
    /// every calendarView with ErrorInvalidParameter. Regression for that.
    /// </summary>
    [Fact]
    public void Calendar_window_has_no_raw_plus_or_space()
    {
        var from = new DateTimeOffset(2026, 12, 4, 12, 32, 33, TimeSpan.FromHours(1));

        var query = GraphQuery.CalendarWindow(from, from.AddDays(1));

        Assert.DoesNotContain("+", query);
        Assert.DoesNotContain(" ", query);
    }

    [Fact]
    public void Calendar_window_is_sent_as_utc()
    {
        var from = new DateTimeOffset(2026, 12, 4, 12, 32, 33, TimeSpan.FromHours(1));

        var query = GraphQuery.CalendarWindow(from, from.AddHours(2));

        Assert.Equal(
            "startDateTime=2026-12-04T11%3A32%3A33Z&endDateTime=2026-12-04T13%3A32%3A33Z",
            query);
    }
}
