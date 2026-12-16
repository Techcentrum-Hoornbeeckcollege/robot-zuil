using System.Text.RegularExpressions;

namespace Zuil.Host.Diagnostics;

/// <summary>One log line as the admin panel shows it.</summary>
public sealed record LogEntry(
    long Id,
    DateTimeOffset Time,
    string Level,
    string Category,
    string Message,
    string? Exception);

/// <summary>
/// The most recent log lines, kept in memory so the admin panel can show them.
/// </summary>
/// <remarks>
/// Before this, the only way to see why something failed was a terminal on the
/// Pi. Only the newest <see cref="Capacity"/> lines are kept and nothing is
/// written to disk. Every line is scrubbed of anything that looks like a
/// credential before it is stored, and exceptions keep only their type and
/// message, not the stack trace.
/// </remarks>
public sealed partial class LogBuffer : ILoggerProvider
{
    public const int Capacity = 1000;

    private const int MaxLength = 2000;

    private readonly Queue<LogEntry> _entries = new();
    private readonly object _lock = new();
    private long _nextId = 1;

    public ILogger CreateLogger(string categoryName) => new BufferLogger(this, categoryName);

    public void Dispose()
    {
    }

    /// <summary>Entries with an id above <paramref name="after"/>, oldest first.</summary>
    public IReadOnlyList<LogEntry> Since(long after, LogLevel minimum)
    {
        lock (_lock)
        {
            return [.. _entries.Where(e => e.Id > after && Rank(e.Level) >= (int)minimum)];
        }
    }

    internal void Add(DateTimeOffset time, LogLevel level, string category, string message, Exception? ex)
    {
        var text = Clip(Scrub(message));
        var exception = ex is null ? null : Clip(Scrub($"{ex.GetType().Name}: {ex.Message}"));

        lock (_lock)
        {
            _entries.Enqueue(new LogEntry(_nextId++, time, level.ToString(), category, text, exception));
            while (_entries.Count > Capacity)
            {
                _entries.Dequeue();
            }
        }
    }

    /// <summary>
    /// Blanks anything that looks like a credential. The app does not log
    /// secrets on purpose; this is the net under that, for a library that might.
    /// </summary>
    internal static string Scrub(string text)
    {
        text = SecretParameter().Replace(text, "$1=***");
        text = BearerToken().Replace(text, "Bearer ***");
        text = JsonSecret().Replace(text, "$1\"***\"");
        return text;
    }

    private static string Clip(string text) =>
        text.Length <= MaxLength ? text : string.Concat(text.AsSpan(0, MaxLength), "…");

    private static int Rank(string level) =>
        Enum.TryParse<LogLevel>(level, out var parsed) ? (int)parsed : 0;

    [GeneratedRegex(@"(client_secret|secret|password|pin|client_assertion|access_token|refresh_token)=[^&\s""']*", RegexOptions.IgnoreCase)]
    private static partial Regex SecretParameter();

    [GeneratedRegex(@"Bearer\s+[A-Za-z0-9\-_\.=]+", RegexOptions.IgnoreCase)]
    private static partial Regex BearerToken();

    [GeneratedRegex(@"(""(?:secret|clientSecret|password|newPassword|currentPassword|certificatePassword|access_token)""\s*:\s*)""[^""]*""", RegexOptions.IgnoreCase)]
    private static partial Regex JsonSecret();

    private sealed class BufferLogger(LogBuffer buffer, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(logLevel))
            {
                return;
            }

            buffer.Add(DateTimeOffset.Now, logLevel, category, formatter(state, exception), exception);
        }
    }
}
